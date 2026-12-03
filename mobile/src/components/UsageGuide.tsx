import { useState } from 'react';
import { EvoraButton, EvoraModal, EvoraText } from './ui';
import { useLocale, uxCopy as c } from '../i18n/runtime';
export function UsageGuide({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  useLocale(); const [step, setStep] = useState(0); const item = c.guideSteps[step];
  return <EvoraModal visible={visible} title={c.guide} onClose={onClose} closeLabel={c.close}>
    <EvoraText accessibilityLiveRegion="polite" accessibilityLabel={c.step(step + 1, c.guideSteps.length)}>{c.step(step + 1, c.guideSteps.length)}</EvoraText>
    <EvoraText variant="heading" accessibilityRole="header">{item.title}</EvoraText><EvoraText>{item.body}</EvoraText>
    <EvoraButton label={c.previous} variant="secondary" disabled={step === 0} onPress={() => setStep(i => i - 1)} />
    {step < c.guideSteps.length - 1 ? <EvoraButton label={c.next} onPress={() => setStep(i => i + 1)} /> : null}
  </EvoraModal>;
}
