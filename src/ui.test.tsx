import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { CodeSlots, ConfirmDialog, PasswordField, Segmented, SelectField, Stepper, ToastProvider, useToast } from './components/ui';
import { Tooltip } from './components/fx';
import { readFileSync } from 'node:fs';

describe('CodeSlots', () => {
  it('cola o código completo e dispara onComplete', async () => {
    const done = vi.fn(); render(<CodeSlots onComplete={done} />);
    await userEvent.click(screen.getByLabelText('Dígito 1 de 6')); await userEvent.paste('123 456');
    expect(done).toHaveBeenCalledWith('123456'); expect(screen.getByLabelText('Dígito 6 de 6')).toHaveValue('6');
  });
  it('avança o foco ao digitar e volta com Backspace', async () => {
    render(<CodeSlots />); await userEvent.click(screen.getByLabelText('Dígito 1 de 6')); await userEvent.keyboard('12');
    expect(screen.getByLabelText('Dígito 3 de 6')).toHaveFocus(); await userEvent.keyboard('{Backspace}');
    expect(screen.getByLabelText('Dígito 2 de 6')).toHaveFocus();
  });
  it('ignora caracteres não numéricos', async () => { render(<CodeSlots />); await userEvent.type(screen.getByLabelText('Dígito 1 de 6'), 'a'); expect(screen.getByLabelText('Dígito 1 de 6')).toHaveValue(''); });
});
describe('PasswordField', () => {
  it('mostra e oculta a senha com botão rotulado', async () => {
    render(<PasswordField label="Senha" />); const input = screen.getByLabelText('Senha'); expect(input).toHaveAttribute('type', 'password');
    await userEvent.click(screen.getByRole('button', { name: 'Mostrar senha' })); expect(input).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Ocultar senha' })).toBeInTheDocument();
  });
  it('associa a mensagem de erro ao campo', () => { render(<PasswordField label="Senha" error="Muito curta" />); const i = screen.getByLabelText('Senha'); expect(i).toBeInvalid(); expect(i).toHaveAccessibleDescription('Muito curta'); });
});
describe('Segmented', () => {
  it('é um radiogroup navegável por setas', async () => {
    function T() { const [v, set] = useState('a'); return <Segmented label="Tipo" value={v} onChange={set} options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} />; }
    render(<T />); screen.getByRole('radio', { name: 'A' }).focus(); await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'B' })).toBeChecked(); expect(screen.getByRole('radio', { name: 'B' })).toHaveFocus();
  });
});
describe('Stepper', () => { it('marca a etapa atual', () => { render(<Stepper steps={['Dados', 'Senha']} current={1} />); expect(screen.getByText(/2\. Senha/).closest('li')).toHaveAttribute('aria-current', 'step'); }); });
describe('ConfirmDialog', () => {
  it('é um diálogo modal, fecha com Esc e exige confirmação', async () => {
    const ok = vi.fn(), no = vi.fn(); render(<ConfirmDialog title="Excluir?" message="x" onConfirm={ok} onCancel={no} />);
    expect(screen.getByRole('dialog', { name: 'Excluir?' })).toHaveAttribute('aria-modal', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Excluir' })); expect(ok).toHaveBeenCalled();
    await userEvent.keyboard('{Escape}'); expect(no).toHaveBeenCalled();
  });
});
describe('SelectField (lista customizada)', () => {
  function T() { const [v, set] = useState('a'); return <SelectField label="Categoria" value={v} onChange={set}><option value="a">Alfa</option><option value="b">Beta</option></SelectField>; }
  it('abre, navega por setas e seleciona com Enter', async () => {
    render(<T />); const cb = screen.getByRole('combobox', { name: 'Categoria' }); cb.focus(); await userEvent.keyboard('{ArrowDown}');
    expect(cb).toHaveAttribute('aria-expanded', 'true'); expect(screen.getAllByRole('option')).toHaveLength(2);
    await userEvent.keyboard('{ArrowDown}{Enter}'); expect(cb).toHaveTextContent('Beta'); expect(cb).toHaveAttribute('aria-expanded', 'false');
  });
  it('fecha com Esc sem alterar o valor', async () => { render(<T />); const cb = screen.getByRole('combobox'); cb.focus(); await userEvent.keyboard('{Enter}{ArrowDown}{Escape}'); expect(cb).toHaveTextContent('Alfa'); expect(cb).toHaveAttribute('aria-expanded', 'false'); });
});
describe('Tooltip', () => {
  it('liga a dica ao gatilho e aparece no foco', async () => {
    render(<Tooltip text="Explicação"><button>Ajuda</button></Tooltip>); const b = screen.getByRole('button', { name: 'Ajuda' });
    expect(b).toHaveAccessibleDescription('Explicação'); expect(screen.getByRole('tooltip', { hidden: true })).toHaveAttribute('data-open', 'false');
    await userEvent.tab(); expect(screen.getByRole('tooltip')).toHaveAttribute('data-open', 'true');
  });
});
describe('Toast com desfazer', () => {
  it('mostra a ação, executa e tem botão de dispensar', async () => {
    const undo = vi.fn(); function T() { const t = useToast(); return <button onClick={() => t('success', 'Excluído.', { label: 'Desfazer', onClick: undo })}>go</button>; }
    render(<ToastProvider><T /></ToastProvider>); await userEvent.click(screen.getByText('go'));
    expect(screen.getByRole('status')).toHaveTextContent('Excluído.'); expect(screen.getByRole('button', { name: 'Dispensar aviso' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Desfazer/ })); expect(undo).toHaveBeenCalled();
  });
});
describe('estilos', () => {
  const css = readFileSync('src/styles/app.css', 'utf8') + readFileSync('src/styles/tokens.css', 'utf8');
  it('respeita prefers-reduced-motion e a preferência do app', () => { expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)/); expect(css).toMatch(/data-motion="reduce"/); });
  it('desliga animações decorativas com movimento reduzido', () => { expect(css).toMatch(/prefers-reduced-motion: reduce\) \{ \.ring/); expect(css).toMatch(/\.hero::before, \.panel::before \{ display: none; \}/); });
  it('não usa roxo/índigo nem gradientes multicoloridos', () => { expect(css).not.toMatch(/#(6[0-9a-f]|7[0-9a-f]|8[0-9a-f])[0-9a-f]{2}(c|d|e|f)[0-9a-f]/i); expect(css.match(/linear-gradient/g)?.length ?? 0).toBeLessThanOrEqual(8); });
});
