// Development-only acceptance harness. No application/auth/navigation source changes.
const fs = require('node:fs'); const crypto = require('node:crypto');
const folder = '.artifacts/finance-dashboard-acceptance';
const input = JSON.parse(fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, ''));
const env = fs.readFileSync('mobile/.env.development.local', 'utf8');
const base = new URL(env.match(/^EXPO_PUBLIC_API_URL=(.*)$/m)[1].trim().replace(/^['"]|['"]$/g, ''));
if (base.protocol !== 'http:' || !/^192\.168\.\d+\.\d+$/.test(base.hostname) || base.port !== '5080' || base.username || base.password || base.search) throw Error('Unexpected development API target');
if (!/^[a-f0-9]{32}$/.test(input.tag)) throw Error('Invalid test tag');
const guid = x => typeof x === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);
const owned = { tag: input.tag, label: 'TEST Finance Dashboard', users: [], households: [], spaces: [], records: [], requests: [] };
const results = [];
function save() { fs.writeFileSync(folder + '/owned.json', JSON.stringify(owned, null, 2)); }
function check(name, ok) { results.push({ name, status: ok ? 'PASS' : 'FAIL' }); fs.writeFileSync(folder + '/results.json', JSON.stringify(results, null, 2)); if (!ok) throw Error('Acceptance failed: ' + name); }
async function call(path, method = 'GET', body, access, expected = 200, version) {
  const r = await fetch(base.origin + path, { method, signal: AbortSignal.timeout(20000), headers: { ...(body ? {'Content-Type':'application/json'} : {}), ...(access ? {Authorization: 'Bearer ' + access} : {}), ...(version ? {'If-Match': '"' + version + '"'} : {}) }, body: body ? JSON.stringify(body) : undefined });
  const request = r.headers.get('x-request-id'); if (/^[a-f0-9]{32}$/i.test(request ?? '')) { owned.requests.push(request); save(); }
  if (r.status !== expected) throw Error('Unexpected HTTP ' + r.status + ' at ' + method + ' ' + path.split('?')[0]);
  if (expected >= 400 || expected === 204) return undefined;
  return r.headers.get('content-type')?.includes('json') ? r.json() : r.text();
}
function record(kind, value) { if (!guid(value.id)) throw Error('Invalid owned row'); owned.records.push({ kind, id: value.id, spaceId: value.spaceId }); save(); return value; }
const rows = [
  ['GROCERIES','3500.00','2026-12-02','TEST Market 1'], ['GROCERIES','2000.00','2026-12-31','TEST Market 2'],
  ['BILLS','1250.00','2026-12-03','TEST Elektrik'], ['BILLS','650.00','2026-12-04','TEST Internet'],
  ['TRANSPORT','2400.00','2026-12-05','TEST Benzin'], ['RENT','12000.00','2026-12-01','TEST Kira'],
  ['GROCERIES','1000.00','2026-11-01','TEST Kasim Market'], ['BILLS','500.00','2026-11-15','TEST Kasim Fatura'], ['RENT','1500.00','2026-11-30','TEST Kasim Konut'],
];
const query = (from = '2026-12-01', to = '2027-01-01', currency = 'TRY') => '?fromDate=' + from + '&toDateExclusive=' + to + '&currencyCode=' + currency;
async function seedSpace(root, access, label) {
  const space = await call(root + '/space','POST',{currencyCode:'TRY',reportTimeZone:'Europe/Istanbul'},access,201);
  owned.spaces.push({ id: space.id, userId: space.userId, householdId: space.householdId, label }); save();
  const categories = (await call(root + '/categories?pageSize=100','GET',undefined,access)).items;
  const wanted = { GROCERIES:'Market', BILLS:'Faturalar', TRANSPORT:'Ulaşım', RENT:'Konut' };
  for (const [code,name] of Object.entries(wanted)) {
    let category = categories.find(c => c.code === code);
    if (!category) category = await call(root + '/categories','POST',{code,name},access,201);
    else category = await call(root + '/categories/' + category.id,'PUT',{code,name,isArchived:false},access,200,category.concurrencyToken);
    record('category',category); wanted[code] = category.id;
  }
  for (const [code,amount,occurredOn,description] of rows) record('expense', await call(root + '/expenses','POST',{categoryId:wanted[code],amount,currencyCode:'TRY',occurredOn,kind:'Purchase',refundOfExpenseId:null,status:'Posted',description,clientRequestId:crypto.randomUUID()},access,201));
  for (const [categoryId, amount] of [[null,'25000.00'],[wanted.GROCERIES,'6000.00']]) record('budget',await call(root + '/budgets','POST',{categoryId,amount,currencyCode:'TRY',periodStart:'2026-12-01',periodEndExclusive:'2027-01-01',isActive:true,clientRequestId:crypto.randomUUID()},access,201));
  const schedule = record('schedule', await call(root + '/recurring-expenses','POST',{categoryId:wanted.BILLS,amount:'900.00',currencyCode:'TRY',description:'TEST unpaid payment - not an expense',anchorDate:'2026-12-20',frequency:'Monthly',interval:1,endDate:'2026-12-20',timeZone:'Europe/Istanbul',clientRequestId:crypto.randomUUID()},access,201));
  const preview = await call(root + '/recurring-expenses/' + schedule.id + '/preview' + query(),'GET',undefined,access);
  const reminders = await call(root + '/recurring-expenses/' + schedule.id + '/generate','POST',{fromDate:'2026-12-01',toDateExclusive:'2027-01-01',previewToken:preview.previewToken},access,200,preview.concurrencyToken);
  reminders.forEach(r => record('reminder',r)); check(label + ': one unpaid reminder',reminders.length === 1 && reminders[0].status === 'Pending' && reminders[0].settledExpenseId === null);
  const overview = await call(root + '/reports/overview' + query(),'GET',undefined,access);
  fs.writeFileSync(folder + '/' + label + '-december.json',JSON.stringify(overview,null,2));
  check(label + ': December expense 21800, income/refunds 0',overview.summary.netExpenses === '21800.00' && overview.summary.grossExpenses === '21800.00' && overview.summary.income === '0.00' && overview.summary.refunds === '0.00' && overview.summary.purchaseCount === 6);
  for (const [code,amount] of [['GROCERIES','5500.00'],['BILLS','1900.00'],['TRANSPORT','2400.00'],['RENT','12000.00']]) check(label + ': ' + code,overview.categories.find(c => c.code === code)?.netExpenses === amount);
  const general = overview.budgetComparison.find(b => b.categoryId === null), grocery = overview.budgetComparison.find(b => b.categoryId === wanted.GROCERIES);
  check(label + ': general budget',general?.spent === '21800.00' && general.remaining === '3200.00' && general.overBudget === '0.00' && general.percentage === '87.20');
  check(label + ': grocery budget',grocery?.spent === '5500.00' && grocery.remaining === '500.00' && grocery.percentage === '91.67');
  check(label + ': unpaid 900 excluded from actual expense',overview.upcomingPayments.pendingAmount === '900.00' && overview.upcomingPayments.payments.totalCount === 1 && overview.upcomingPayments.payments.items[0].status === 'Pending');
  check(label + ': exact December boundaries',overview.meta.fromDate === '2026-12-01' && overview.meta.toDateExclusive === '2027-01-01' && overview.meta.currencyCode === 'TRY' && overview.monthlyTrend.length === 1 && overview.monthlyTrend[0].totals.netExpenses === '21800.00');
  const two = await call(root + '/reports/overview' + query('2026-11-01'),'GET',undefined,access);
  fs.writeFileSync(folder + '/' + label + '-trend.json',JSON.stringify(two,null,2));
  check(label + ': November 3000 / December 21800',two.summary.netExpenses === '24800.00' && two.monthlyTrend.length === 2 && two.monthlyTrend[0].totals.netExpenses === '3000.00' && two.monthlyTrend[1].totals.netExpenses === '21800.00');
  for (const [path,expected] of [['summary',overview.summary],['categories',overview.categories],['monthly-trend',overview.monthlyTrend],['budget-comparison',overview.budgetComparison],['upcoming-payments',overview.upcomingPayments]]) {
    const part = await call(root + '/reports/' + path + query(),'GET',undefined,access); check(label + ': standalone ' + path,JSON.stringify(part.data) === JSON.stringify(expected));
  }
  await call(root + '/reports/overview' + query('2026-12-01','2027-01-01','USD'),'GET',undefined,access,400);
  await call(root + '/expenses','POST',{categoryId:wanted.GROCERIES,amount:'10.00',currencyCode:'USD',occurredOn:'2026-12-01',kind:'Purchase',status:'Posted',clientRequestId:crypto.randomUUID()},access,400);
  check(label + ': foreign currency rejected',true);
  check(label + ': all report decimal strings finite',!JSON.stringify(overview).includes('NaN') && overview.categories.every(c => Number.isFinite(Number(c.netExpenses))));
  return {space,overview,expense:owned.records.find(r => r.kind === 'expense' && r.spaceId === space.id)};
}
(async()=>{
  try {
    save(); await call('/health/ready'); await call('/openapi/v1.json'); check('Development API and SQL readiness',true);
    const accounts = {};
    for (const alias of ['owner','member','outsider']) {
      const credential = input.accounts[alias];
      const user = await call('/api/auth/register','POST',{...credential,displayName:'TEST Finance Dashboard '+alias},undefined,201);
      owned.users.push({alias,id:user.id}); save();
      const pair = await call('/api/auth/login','POST',credential); accounts[alias] = {user,access:pair.accessToken,refresh:pair.refreshToken};
    }
    const owner = accounts.owner.access;
    const house = await call('/api/households','POST',{name:'TEST Finance Dashboard '+input.tag.slice(0,8),description:'Isolated synthetic acceptance household'},owner,201); owned.households.push({id:house.id,label:house.name}); save();
    const invite = await call('/api/households/'+house.id+'/invitations','POST',{maxUses:1},owner,201);
    await call('/api/households/invitations/accept','POST',{token:invite.token},accounts.member.access);
    const personal = await seedSpace('/api/me/finance',owner,'personal');
    const sharedRoot = '/api/households/'+house.id+'/finance'; const shared = await seedSpace(sharedRoot,owner,'shared');
    const memberShared = await call(sharedRoot+'/reports/overview'+query(),'GET',undefined,accounts.member.access);
    check('Member sees only shared report with shared space identity',memberShared.meta.spaceId === shared.space.id && memberShared.meta.userId === null && memberShared.meta.householdId === house.id && memberShared.summary.netExpenses === '21800.00');
    await call('/api/me/finance/expenses/'+personal.expense.id,'GET',undefined,accounts.member.access,404);
    await call(sharedRoot+'/expenses/'+personal.expense.id,'GET',undefined,accounts.member.access,404);
    await call('/api/me/finance/expenses/'+shared.expense.id,'GET',undefined,owner,404);
    await call(sharedRoot+'/reports/overview'+query(),'GET',undefined,accounts.outsider.access,404);
    await call(sharedRoot+'/expenses/'+shared.expense.id,'GET',undefined,accounts.outsider.access,404);
    await call('/api/me/finance/space','GET',undefined,accounts.member.access,404);
    check('Personal/member/outsider/cross-scope isolation',true);
    for (const account of Object.values(accounts)) await call('/api/auth/logout','POST',{refreshToken:account.refresh},account.access,204);
    require('node:child_process').execFileSync(process.execPath, ['scripts/finance-dashboard/Build-Preservation.cjs']); check('Retained for Android; no cleanup run',true); console.log(JSON.stringify({status:'PASS',assertions:results.length,users:owned.users.length,spaces:owned.spaces.length,households:owned.households.length,retained:true}));
  } catch(error) { console.error(error instanceof Error && /^(Unexpected HTTP|Acceptance failed:|Invalid owned)/.test(error.message) ? error.message : 'Acceptance stopped safely; inspect owned manifest. Secrets withheld.'); process.exitCode=1; }
})();
