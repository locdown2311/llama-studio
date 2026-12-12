'use strict';
const assert = require('node:assert/strict');

// node tests/interface/run.cjs --chat-motion
module.exports = async function checkMotion(page) {
  await page.setViewportSize({ width: 1320, height: 780 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const state = await page.evaluate(async () => {
    const tick = () => new Promise(resolve => requestAnimationFrame(resolve));
    const first = newConv();
    first.title = 'Primeira janela';
    first.messages.push({ role: 'user', content: 'Teste' });
    renderChat();
    const second = newConv();
    second.title = 'Segunda janela';
    second.messages.push({ role: 'user', content: 'Outra conversa' });
    renderChat();
    renderConvList();
    await tick();
    selectConv(first.id);
    const switched = $('#messages').getAnimations().some(a => a.id === 'conversation-switch');
    first.messages.push({ role: 'assistant', content: '', reasoning: '', tool_calls: [] });
    renderMessages();
    const answer = first.messages.at(-1);
    answer.content = 'Resposta em partes.';
    renderMessages();
    const bubble = $('#messages .msg-ai .md');
    const start = bubble?.getAnimations().find(a => a.id === 'reply-appear');
    answer.content += ' Segunda parte.';
    renderMessages();
    const stable = start && $('#messages .msg-ai .md').getAnimations().includes(start);
    await tick();
    const row = [...document.querySelectorAll('#conv-list .conv')].find(el => el.title === second.title);
    S.convs = S.convs.filter(c => c.id !== second.id);
    renderConvList();
    await tick();
    const leaving = row?.inert && row.getAnimations().length > 0;
    const dismiss = window.StudioChat.showToast($('#toasts'), { message: 'Teste animado', icon: '' }, 0);
    await tick();
    const toast = $('#toasts').lastElementChild;
    const entered = toast.getAnimations().length > 0;
    dismiss();
    await tick();
    const fading = toast.inert && toast.getAnimations().length > 0;
    return { switched, stable: !!stable, leaving: !!leaving, entered, fading };
  });
  assert.deepEqual(state, { switched: true, stable: true, leaving: true, entered: true, fading: true });
  await page.waitForFunction(() => !document.querySelector('#conv-list [inert], #toasts [inert]'));
  const streaming = await page.evaluate(async () => {
    const c = cur();
    S.runs.set(c.id, new AbortController());
    try {
      renderMessages();
      const paragraph = $('#messages .md-live p');
      c.messages.at(-1).content += '\n\nNovo parágrafo.';
      renderMessages();
      await StudioChat.afterChatUpdate();
      const last = $('#messages .md-live p:last-child');
      return [!!paragraph && paragraph === $('#messages .md-live p'), last?.textContent,
        last?.getAnimations().some(a => a.id === 'stream-block')];
    } finally {
      S.runs.delete(c.id);
      renderMessages();
    }
  });
  assert.deepEqual(streaming, [true, 'Novo parágrafo.', true]);
  const explorer = await page.evaluate(async () => {
    const tree = workspacePanel.tree;
    const mode = workspacePanel.explorer;
    const folder = { item: { path: 'src', rel: 'src', name: 'src', dir: true }, depth: 0 };
    const file = { item: { path: 'src/a', rel: 'src/a', name: 'a' }, depth: 1 };
    try {
      workspacePanel.explorer = 'tree';
      workspacePanel.tree = [folder];
      await StudioChat.afterChatUpdate();
      workspacePanel.tree = [{ ...folder, open: true }, file];
      await StudioChat.afterChatUpdate();
      const entered = $('#ws-tree [data-rel="src/a"]')?.getAnimations().length > 0;
      workspacePanel.explorer = 'changes';
      await StudioChat.afterChatUpdate();
      return [entered, $('#ws-changes').getAnimations().some(a => a.id === 'workspace-switch')];
    } finally {
      workspacePanel.explorer = mode;
      workspacePanel.tree = tree;
    }
  });
  assert.deepEqual(explorer, [true, true]);
  const dialogMotion = await page.evaluate(async () => {
    confirmBox('Teste de movimento');
    await new Promise(resolve => requestAnimationFrame(resolve));
    const el = document.querySelector('.modal-back:not(.closing) > .modal');
    const value = () => [getComputedStyle(el).animationName, el.getAnimations()[0]?.playState];
    const enter = value();
    await Promise.all(el.getAnimations().map(a => a.finished));
    closeAllModals();
    await new Promise(resolve => requestAnimationFrame(resolve));
    return [enter, value()];
  });
  assert.deepEqual(dialogMotion, [['dialog-lift', 'running'], ['dialog-dismiss', 'running']]);
  await page.waitForFunction(() => !document.querySelector('.modal-back'));
  const native = await page.evaluate(async () => {
    const buttons = document.querySelectorAll('#win-ctrl button');
    const active = () => $('#app').getAnimations().map(a => a.id);
    buttons[1].click();
    studioWinMax(true);
    const max = active();
    studioWinMax(false);
    const normal = active();
    buttons[0].click();
    buttons[0].click();
    const min = active();
    await new Promise(resolve => setTimeout(resolve, 170));
    studioWinMax(false, true);
    studioWinMax(false);
    return { max, normal, min, restore: active(), commands: window.windowCommands.filter(c => c.startsWith('win:')) };
  });
  assert.deepEqual(native, { max: ['studio-maximize'], normal: ['studio-unmaximize'], min: ['studio-minimize'], restore: ['studio-restore'], commands: ['win:max', 'win:min'] });
  await page.evaluate(() => openSettings('look'));
  const profile = page.getByLabel('Animações', { exact: true });
  assert.equal(await profile.inputValue(), 'fluid');
  for (const [mode, duration] of [['subtle', 60], ['off', 0], ['expressive', 135]]) {
    await profile.selectOption(mode);
    assert.deepEqual(await page.evaluate(() => {
      const motion = StudioChat.playMotion($('#set-pane'), [{ opacity: .9 }, { opacity: 1 }], { duration: 100 });
      return [store.get('settings').motion, motion?.effect.getTiming().duration || 0, prefersReducedMotion()];
    }), [mode, duration, mode === 'off']);
  }
  assert.deepEqual(await page.evaluate(() => {
    showSetPage('model');
    const pane = $('#view-settings');
    pane.scrollTop = 90;
    const saved = pane.scrollTop;
    showSetPage('look');
    showSetPage('model');
    return [saved > 0, pane.scrollTop === saved, $('#set-pane').getAnimations().some(a => a.id === 'settings-switch')];
  }), [true, true, true]);
  await page.evaluate(() => { setView('chat'); openSettings('look'); });
  assert.equal(await profile.inputValue(), 'expressive');
  await page.evaluate(() => setView('chat'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.deepEqual(await page.evaluate(async () => {
    studioWinMax(true);
    document.querySelector('#win-ctrl button').click();
    const immediate = window.windowCommands.at(-1);
    const dismiss = window.StudioChat.showToast($('#toasts'), { message: 'Sem animação', icon: '' }, 0);
    await Promise.resolve();
    const toast = $('#toasts').lastElementChild;
    const animations = [...$('#app').getAnimations(), ...toast.getAnimations()];
    dismiss();
    await Promise.resolve();
    return [immediate, animations.length, toast.isConnected];
  }), ['win:min', 0, false]);
  console.log('Conversa, streaming, avisos, comandos de janela e movimento reduzido: ok.');
};
