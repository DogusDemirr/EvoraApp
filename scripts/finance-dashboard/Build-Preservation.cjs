const fs = require('node:fs');
const folder = '.artifacts/finance-dashboard-acceptance';
const owned = JSON.parse(fs.readFileSync(folder + '/owned.json','utf8').replace(/^\uFEFF/,''));
const guid = x => typeof x === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);
if (!/^[a-f0-9]{32}$/.test(owned.tag) || owned.users.length !== 3 || owned.spaces.length !== 2 || owned.households.length !== 1 || !owned.users.every(x => guid(x.id) && ['owner','member','outsider'].includes(x.alias) && (!x.loginEmail || x.alias === 'owner' && x.loginEmail === 'test@evora.test')) || !owned.spaces.every(x => guid(x.id)) || !owned.households.every(x => guid(x.id)) || !owned.requests.every(x => /^[a-f0-9]{32}$/i.test(x))) throw Error('Unexpected test ownership manifest');
const identityChecks = owned.users.map(u => `(Id='${u.id}' AND Email=N'${u.loginEmail ?? `finance-test-${owned.tag}-${u.alias}@integration.evora.test`}')`).join(' OR ');
const users = owned.users.map(x => "'"+x.id+"'").join(','), spaces = owned.spaces.map(x => "'"+x.id+"'").join(','), houses = owned.households.map(x => "'"+x.id+"'").join(',');
const requests = owned.requests.map(x => "'"+x.replace(/^(........)(....)(....)(....)(............)$/,'$1-$2-$3-$4-$5')+"'").join(',');
const cases = { Users:`Id NOT IN (${users})`, RefreshTokenSessions:`UserId NOT IN (${users})`, PasswordResetTokens:`UserId NOT IN (${users})`,
  AuthAuditEvents:`(UserId IS NULL OR UserId NOT IN (${users})) AND (RequestId IS NULL OR RequestId NOT IN (${requests}))`,
  Households:`Id NOT IN (${houses})`,HouseholdMembers:`HouseholdId NOT IN (${houses})`,HouseholdInvitations:`HouseholdId NOT IN (${houses})`,FinanceSpaces:`Id NOT IN (${spaces})` };
for (const table of ['ExpenseCategories','Expenses','Incomes','Budgets','FinanceChanges','RecurringExpenses','PaymentReminders']) cases[table] = `SpaceId NOT IN (${spaces})`;
let sql = fs.readFileSync('scripts/finance-dashboard/Fingerprints.sql','utf8');
sql = sql.replace('DECLARE @table sysname,@sql nvarchar(max);','DECLARE @table sysname,@sql nvarchar(max),@where nvarchar(max);');
sql = sql.replace(' SET @sql=',` SET @where = CASE @table ${Object.entries(cases).map(([t,w]) => "WHEN '"+t+"' THEN N' WHERE "+w.replaceAll("'","''")+"'").join(' ')} ELSE N'' END;\n SET @sql=`);
sql = sql.replaceAll("QUOTENAME(@table)+N'", "QUOTENAME(@table)+@where+N'");
fs.writeFileSync(folder + '/preservation.sql',sql);
fs.writeFileSync(folder + '/owned-counts.sql', `SET NOCOUNT ON;
IF DB_NAME()<>N'Evora' THROW 51000,'Wrong SQL target',1;
SELECT s.Id AS TestSpaceId,CASE WHEN s.UserId IS NULL THEN 'Shared' ELSE 'Personal' END AS Scope,
(SELECT COUNT(*) FROM Expenses e WHERE e.SpaceId=s.Id) AS ExpenseRows,
(SELECT SUM(Amount) FROM Expenses e WHERE e.SpaceId=s.Id AND OccurredOn>='2026-12-01' AND OccurredOn<'2027-01-01') AS DecemberExpense,
(SELECT SUM(Amount) FROM Expenses e WHERE e.SpaceId=s.Id AND OccurredOn>='2026-11-01' AND OccurredOn<'2026-12-01') AS NovemberExpense,
(SELECT COUNT(*) FROM Budgets b WHERE b.SpaceId=s.Id) AS Budgets,
(SELECT COUNT(*) FROM PaymentReminders p WHERE p.SpaceId=s.Id) AS Reminders
FROM FinanceSpaces s WHERE s.Id IN (${spaces});`);
fs.writeFileSync(folder + '/cleanup-preview.sql', `-- NOT EXECUTED. Keep @Execute=0 until the user confirms Android acceptance and cleanup.
SET NOCOUNT ON; SET XACT_ABORT ON;
DECLARE @Execute bit=0;
IF DB_NAME()<>N'Evora' THROW 51000,'Wrong SQL target',1;
SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
BEGIN TRANSACTION;
DECLARE @users TABLE(Id uniqueidentifier PRIMARY KEY);
INSERT @users VALUES ${owned.users.map(u => "('"+u.id+"')").join(',')};
DECLARE @spaces TABLE(Id uniqueidentifier PRIMARY KEY);
INSERT @spaces VALUES ${owned.spaces.map(s => "('"+s.id+"')").join(',')};
DECLARE @houses TABLE(Id uniqueidentifier PRIMARY KEY);
INSERT @houses VALUES ${owned.households.map(h => "('"+h.id+"')").join(',')};
IF (SELECT COUNT(*) FROM Users WHERE (${identityChecks}) AND DisplayName LIKE N'TEST Finance Dashboard %')<>3 THROW 51000,'Owned test identity mismatch',1;
IF (SELECT COUNT(*) FROM Households WHERE Id IN (SELECT Id FROM @houses) AND CreatedByUserId IN (SELECT Id FROM @users) AND Name LIKE N'TEST Finance Dashboard %')<>1 THROW 51000,'Owned test household mismatch',1;
IF EXISTS(SELECT 1 FROM HouseholdMembers WHERE HouseholdId IN (SELECT Id FROM @houses) AND UserId NOT IN (SELECT Id FROM @users)) THROW 51000,'A non-test member exists; cleanup refused',1;
IF EXISTS(SELECT 1 FROM HouseholdMembers WHERE UserId IN (SELECT Id FROM @users) AND HouseholdId NOT IN (SELECT Id FROM @houses)) THROW 51000,'Test account joined another household; cleanup refused',1;
IF (SELECT COUNT(*) FROM FinanceSpaces WHERE Id IN (SELECT Id FROM @spaces) AND (UserId IN (SELECT Id FROM @users) OR HouseholdId IN (SELECT Id FROM @houses)))<>2 THROW 51000,'Owned space mismatch',1;
IF EXISTS(SELECT 1 FROM FinanceSpaces WHERE (UserId IN (SELECT Id FROM @users) OR HouseholdId IN (SELECT Id FROM @houses)) AND Id NOT IN (SELECT Id FROM @spaces)) THROW 51000,'Unexpected additional finance space',1;
IF EXISTS(SELECT 1 FROM ShoppingLists WHERE HouseholdId IN (SELECT Id FROM @houses)) OR EXISTS(SELECT 1 FROM HouseholdTasks WHERE HouseholdId IN (SELECT Id FROM @houses)) THROW 51000,'Unexpected non-finance test records; review required',1;
SELECT 'PREVIEW ONLY until explicit acceptance' AS Mode,(SELECT COUNT(*) FROM @users) AS Users,(SELECT COUNT(*) FROM @spaces) AS Spaces,(SELECT COUNT(*) FROM Expenses WHERE SpaceId IN (SELECT Id FROM @spaces)) AS Expenses;
IF @Execute<>1 BEGIN ROLLBACK; RETURN; END;
DELETE FinanceChanges WHERE SpaceId IN (SELECT Id FROM @spaces);
DELETE PaymentReminders WHERE SpaceId IN (SELECT Id FROM @spaces);
DELETE RecurringExpenses WHERE SpaceId IN (SELECT Id FROM @spaces);
DELETE Expenses WHERE SpaceId IN (SELECT Id FROM @spaces) AND RefundOfExpenseId IS NOT NULL;
DELETE Expenses WHERE SpaceId IN (SELECT Id FROM @spaces);
DELETE Incomes WHERE SpaceId IN (SELECT Id FROM @spaces);
DELETE Budgets WHERE SpaceId IN (SELECT Id FROM @spaces);
DELETE ExpenseCategories WHERE SpaceId IN (SELECT Id FROM @spaces);
DELETE FinanceSpaces WHERE Id IN (SELECT Id FROM @spaces);
DELETE HouseholdInvitations WHERE HouseholdId IN (SELECT Id FROM @houses);
DELETE HouseholdMembers WHERE HouseholdId IN (SELECT Id FROM @houses);
DELETE Households WHERE Id IN (SELECT Id FROM @houses);
DELETE AuthAuditEvents WHERE UserId IN (SELECT Id FROM @users) OR RequestId IN (${requests});
DELETE PasswordResetTokens WHERE UserId IN (SELECT Id FROM @users);
DELETE RefreshTokenSessions WHERE UserId IN (SELECT Id FROM @users);
DELETE Users WHERE Id IN (SELECT Id FROM @users);
IF EXISTS(SELECT 1 FROM Users WHERE Id IN (SELECT Id FROM @users)) THROW 51000,'Incomplete owned cleanup',1;
COMMIT; PRINT 'Only exact manifest-owned TEST records deleted';`);
