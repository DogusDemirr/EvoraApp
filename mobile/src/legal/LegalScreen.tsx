import { Page } from '../components/Page';
import { EvoraCard, EvoraText } from '../components/ui';
import { useLocale, uxCopy } from '../i18n/runtime';
import { legalDocuments } from './documents';
export function LegalScreen({ document }: { document: 'kvkk' | 'privacy' }) {
  const locale = useLocale(); const text = legalDocuments[locale][document];
  return <Page mode="legal" title={text.title} back><EvoraText accessibilityRole="alert">{uxCopy.draft}</EvoraText>
    {text.sections.map((section, index) => <EvoraCard key={index}><EvoraText variant="heading" accessibilityRole="header">{section.title}</EvoraText><EvoraText>{section.body}</EvoraText></EvoraCard>)}
  </Page>;
}
