import { useState } from 'react';
import { render, screen, userEvent } from '@testing-library/react-native';
import { EvoraButton, EvoraCheckbox, EvoraErrorState, EvoraLoading, EvoraModal, EvoraTextInput } from '../src/components/ui';
import { EvoraTaskCard } from '../src/components/domain';
import { createDemoFixtures } from '../src/demo/fixtures';
import { copy as c } from '../src/i18n';

describe('Erişilebilir ortak bileşenler', () => {
  it('yüklenen buton ikinci kez çalıştırılamaz ve meşgul durumunu bildirir', async () => {
    const press = jest.fn();
    await render(<EvoraButton label={c.save} loading onPress={press} />);
    const button = screen.getByRole('button', { name: c.save });
    expect(button).toBeDisabled(); expect(button).toBeBusy();
    await userEvent.press(button);
    expect(press).not.toHaveBeenCalled();
  });
  it('checkbox durumu renk dışında ekran okuyucuya da aktarılır', async () => {
    function Harness() {
      const [checked, setChecked] = useState(false);
      return <EvoraCheckbox label="Demo ürün" description="1 litre" checked={checked} onChange={() => setChecked(value => !value)} />;
    }
    await render(<Harness />);
    await userEvent.press(screen.getByRole('checkbox', { name: 'Demo ürün' }));
    expect(screen.getByRole('checkbox', { name: 'Demo ürün' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Demo ürün' })).toHaveProp('accessibilityHint', '1 litre');
  });
  it('alan etiketi ve doğrulama hatası erişilebilir biçimde sunulur', async () => {
    await render(<EvoraTextInput label={c.email} error={c.validEmail} value="x" />);
    expect(screen.getByLabelText(c.email)).toHaveProp('accessibilityHint', c.validEmail);
    expect(screen.getByRole('alert')).toHaveTextContent(c.validEmail);
  });
  it('modal iptali tehlikeli eylemi çalıştırmaz', async () => {
    const close = jest.fn(); const remove = jest.fn();
    await render(<EvoraModal visible title={c.removeTaskTitle} onClose={close}><EvoraButton label={c.confirmDelete} onPress={remove} /></EvoraModal>);
    await userEvent.press(screen.getByRole('button', { name: c.cancel }));
    expect(close).toHaveBeenCalledTimes(1); expect(remove).not.toHaveBeenCalled();
  });
  it('görev kartı sorumlu, tarih, durum ve ayrı düzenleme eylemi gösterir', async () => {
    const { tasks, members } = createDemoFixtures(); const edit = jest.fn();
    await render(<EvoraTaskCard task={tasks[0]} member={members[0]} onToggle={jest.fn()} onEdit={edit} />);
    expect(screen.getByText('18.11.2026')).toBeOnTheScreen();
    expect(screen.getByText('Defne')).toBeOnTheScreen();
    expect(screen.getByText(c.pending)).toBeOnTheScreen();
    await userEvent.press(screen.getByRole('button', { name: `${tasks[0].title}: ${c.edit}` }));
    expect(edit).toHaveBeenCalledTimes(1);
  });
  it('yüklenme ve hata durumlarının anlamı ve çıkış eylemi vardır', async () => {
    const retry = jest.fn();
    const result = await render(<EvoraLoading />);
    expect(screen.getByRole('progressbar')).toBeBusy();
    await result.rerender(<EvoraErrorState onRetry={retry} />);
    await userEvent.press(screen.getByRole('button', { name: c.retry }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
