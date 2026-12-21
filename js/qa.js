(function () {
  'use strict';
  const root = document.querySelector('[data-hrqa]');
  if (!root) return;
  const sharePreviewIds = new Set([
    'bf41ff43-e795-448c-960d-86f68844d178',
    '005f4bd4-59e0-47a5-9b07-64117081b089',
    '3355b7cb-1f93-4968-88e4-0a58a2e3ec4a',
    '8562c562-d309-4869-b65c-b8aed5c2a3d2',
    '349ce088-59d4-4191-b1f7-b8d041d3b952',
    'cc6af318-6a28-4fa6-828a-a2c0464c602a',
    '275f2454-413f-41b5-9dc8-05651927ee33',
  ]);
  const mode = root.dataset.hrqa;
  const wechat = /MicroMessenger/i.test(navigator.userAgent);
  const wechatShareKey = 'hrqa-wechat-share';
  const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const cfg = window.HRQA_CONFIG;
  const client = cfg && window.supabase ? window.supabase.createClient(cfg.url, cfg.key, {
    auth: { storageKey: mode === 'admin' ? 'hrqa-admin-session' : 'hrqa-visitor-session', detectSessionInUrl: false }
  }) : null;
  const $ = (selector, within = root) => within.querySelector(selector);
  function node(tag, cls, value) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (value !== undefined && value !== null) n.textContent = String(value);
    return n;
  }
  function date(value) {
    return new Date(value).toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  }
  function message(target, text, error = false) {
    target.replaceChildren(node('p', 'qa-feedback', text));
    target.firstChild.dataset.error = String(error);
  }
  function errorText(error) {
    const text = error && error.message || '';
    if (/anonymous.*disabled/i.test(text)) return '匿名提交尚未开启，请稍后再试。';
    if (/Failed to fetch|fetch failed|NetworkError|Load failed/i.test(text)) return '暂时连接不上，请稍后重试。';
    if (/PGRST202|schema cache|Could not find the function/i.test(text)) return '问答功能正在配置，请稍后再来。';
    if (/Invalid login credentials/i.test(text)) return '邮箱或密码不正确。';
    if (/rate.limit|too many/i.test(text)) return '提交较频繁，请稍后再试。';
    return /[\u4e00-\u9fff]/.test(text) ? text : '操作未完成，请稍后重试。';
  }
  async function rpc(name, args) {
    if (!client) throw new Error('问答功能正在加载，请刷新页面。');
    const { data, error } = await client.rpc('hrqa_' + name, args || {});
    if (error) throw error;
    return data;
  }
  let visitorPromise = null;
  async function visitor() {
    await visitorSession();
    return rpc('visitor_name');
  }
  async function visitorSession() {
    if (visitorPromise) return visitorPromise;
    visitorPromise = establishSession();
    try { await visitorPromise; } finally { visitorPromise = null; }
  }
  async function establishSession() {
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    if (!data.session) {
      const result = await client.auth.signInAnonymously();
      if (result.error) throw result.error;
    }
  }
  function meta(nicknameValue, created, owner) {
    const m = node('div', 'qa-meta');
    m.append(node('span', 'qa-name', nicknameValue), node('span', '', date(created)));
    if (owner) m.append(node('span', 'qa-badge', '站长'));
    return m;
  }
  function button(text, handler, cls) {
    const b = node('button', cls || '', text); b.type = 'button';
    b.addEventListener('click', handler); return b;
  }
  function markdownTools(textarea) { return window.HRQARich && window.HRQARich.attach(textarea); }
  function setEditorValue(textarea, value) { const editor = window.HRQARich && window.HRQARich.get(textarea); if (editor) editor.set(value); else textarea.value = value; }
  function focusEditor(textarea) { const editor = window.HRQARich && window.HRQARich.get(textarea); editor ? editor.focus() : textarea.focus(); }
  function hasEditorText(textarea) { const editor = window.HRQARich && window.HRQARich.get(textarea); return !!(editor ? editor.text() : textarea.value).trim(); }
  function validateEditors(form) { return Array.from(form.querySelectorAll('textarea')).every(t => { const e = window.HRQARich && window.HRQARich.get(t); return !e || e.validate(); }); }
  function markdownBody(value, cls) {
    const body = node('div', cls);
    function inline(target, text) {
      const runs = window.HRQARich ? window.HRQARich.inline(text) : [{ text, bold: false }];
      runs.forEach(run => target.append(run.bold ? node('strong', '', run.text) : document.createTextNode(run.text)));
    }
    let lines = [];
    function flush() { if (lines.length) { const p = node('p'); inline(p, lines.join('\n')); body.append(p); lines = []; } }
    String(value).split('\n').forEach(line => {
      const heading = /^(#{1,3})\s+(.+)$/.exec(line);
      if (heading) { flush(); const h = node('h' + heading[1].length); inline(h, heading[2]); body.append(h); }
      else if (!line.trim()) flush(); else lines.push(line);
    }); flush(); return body;
  }
  async function busy(form, action) {
    const controls = Array.from(form.querySelectorAll('button,input,textarea,select'));
    const editors = Array.from(form.querySelectorAll('textarea')).map(t => window.HRQARich && window.HRQARich.get(t)).filter(Boolean);
    controls.forEach(c => { c.disabled = true; }); editors.forEach(e => e.enable(false));
    try { return await action(); } finally { controls.forEach(c => { c.disabled = false; }); editors.forEach(e => e.enable(true)); }
  }
  function commentForm(container, context, list, reload) {
    const inline = Boolean(context.inlineParent);
    const isAnswer = !!context.id && !context.path && !inline;
    const compactAnswer = isAnswer && !context.management && mode === 'questions';
    const section = node('section', compactAnswer ? 'qa-compact-answer' : inline ? 'qa-inline-comment' : 'qa-section');
    if (!inline && !compactAnswer) section.append(node('h2', '', context.management ? '以站长身份回复' : isAnswer ? '我来回答' : '留下评论'));
    const form = node('form', 'qa-form'); form.method = 'post';
    const editorClass = compactAnswer ? 'qa-composer qa-answer-editor' : '';
    const bodyWrap = node('div', editorClass);
    const bodyId = context.formId || 'qa-comment-body';
    const bodyLabel = node('label', inline || compactAnswer ? 'sr-only' : '', isAnswer ? '你的回答' : '评论内容'); bodyLabel.htmlFor = bodyId;
    const body = node('textarea'); body.id = bodyId; body.required = true; body.maxLength = 6000;
    body.rows = inline ? 1 : compactAnswer ? 2 : 5;
    if (inline) body.placeholder = '写评论';
    if (compactAnswer) body.placeholder = '写回答';
    bodyWrap.append(bodyLabel, body);
    const replyContext = node('div', 'qa-reply-context'); replyContext.hidden = true;
    let parent = context.inlineParent || null, replyItem = null;
    const feedback = node('div'); feedback.setAttribute('role', 'status'); feedback.setAttribute('aria-live', 'polite');
    function adminSendLabel(target) { return target && target.status !== 'published' ? '审核通过并回复' : '发布回复'; }
    const submit = node('button', 'qa-primary', context.management ? adminSendLabel(context.adminTarget) : isAnswer ? '提交回答' : '提交评论'); submit.type = 'submit';
    form.append(replyContext, bodyWrap);
    if (compactAnswer) {
      const toolbar = node('div', 'qa-composer-toolbar');
      toolbar.append(submit); bodyWrap.append(toolbar);
    } else {
      const actions = node('div', 'qa-actions');
      actions.append(submit);
      if (!inline) actions.append(node('span', 'qa-note', context.management ? '以“猎头张振”身份发布。' : isAnswer ? '回答审核后显示。' : '评论审核后显示。'));
      form.append(actions);
    }
    form.append(feedback); section.append(form); container.append(section);
    if (!inline) markdownTools(body);
    function setReply(item) {
      parent = item.id; replyItem = item; replyContext.replaceChildren(node('span', '', '回复 ' + item.nickname + ' '));
      replyContext.append(button('取消回复', () => { parent = null; replyItem = null; replyContext.hidden = true; if (context.management) submit.textContent = adminSendLabel(context.adminTarget); }, 'qa-reply'));
      if (context.management) submit.textContent = adminSendLabel(item);
      replyContext.hidden = false; focusEditor(body);
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (list) list.setReply = setReply;
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!form.reportValidity() || !validateEditors(form)) return;
      busy(form, async () => {
        feedback.replaceChildren();
        try {
          const target = context.management && (replyItem ? { id: replyItem.id, type: 'comment' } : context.adminTarget);
          if (target) await rpc('admin_reply', { p_id: target.id, p_type: target.type, p_body: body.value.trim() });
          else {
            const name = await visitor();
            await rpc('submit_comment', { p_body: body.value.trim(), p_nickname: name,
              p_thread_id: context.id || null, p_article_path: context.path || null,
              p_article_title: context.title || null, p_parent_id: parent });
          }
          setEditorValue(body, ''); parent = context.inlineParent || null; replyContext.hidden = true;
          message(feedback, '已提交，审核通过后就会显示。');
          if (reload) await reload();
        } catch (error) { message(feedback, errorText(error), true); }
      });
    });
  }
  function comments(list, items) {
    list.replaceChildren();
    if (!items.length) { list.append(node('p', 'qa-empty', '还没有公开评论，欢迎交流。')); return; }
    const byId = new Map(items.map(i => [i.id, i]));
    items.forEach(item => {
      const box = node('article', 'qa-comment'); box.id = 'comment-' + item.id;
      box.append(meta(item.nickname, item.created_at, item.is_owner));
      if (item.parent_id && byId.has(item.parent_id)) {
        const p = byId.get(item.parent_id); box.append(node('div', 'qa-quote', '回复 ' + p.nickname + '：' + p.body.slice(0, 160)));
      }
      box.append(markdownBody(item.body, 'qa-message qa-markdown'), button('回复', () => list.setReply && list.setReply(item), 'qa-reply'));
      list.append(box);
    });
  }
  function discussionPager(container, list, context, initial) {
    let items = initial ? initial.messages : [];
    let total = initial ? initial.message_count : 0;
    const more = button('加载更多讨论', async () => {
      more.disabled = true;
      try {
        const data = await rpc('get_thread', { p_id: context.id || null, p_path: context.path || null, p_offset: items.length });
        if (data) {
          const unique = new Map(items.concat(data.messages).map(item => [item.id, item]));
          items = Array.from(unique.values()); total = data.message_count;
        } else total = items.length;
        comments(list, items); more.hidden = items.length >= total; feedback.replaceChildren();
      } catch (error) { message(feedback, errorText(error), true); }
      finally { more.disabled = false; }
    });
    const feedback = node('div'); feedback.setAttribute('role', 'status');
    more.hidden = items.length >= total; container.append(more, feedback); comments(list, items);
  }
  const feedCleanups = [];
  const threadCache = new Map();
  const answerJobs = []; let activeAnswerJobs = 0;
  function queueAnswers(job) {
    answerJobs.push(job);
    function drain() {
      while (activeAnswerJobs < 4 && answerJobs.length) {
        activeAnswerJobs++;
        Promise.resolve().then(answerJobs.shift()).finally(() => { activeAnswerJobs--; drain(); });
      }
    }
    drain();
  }
  function avatar(owner) {
    const box = node('span', 'qa-feed-avatar'); box.setAttribute('aria-hidden', 'true');
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0 2c-4.2 0-7 2.2-7 5v1h14v-1c0-2.8-2.8-5-7-5Z');
    svg.append(path); box.append(svg);
    if (owner) {
      const img = node('img'); img.src = '/images/avatar.jpg'; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
      img.addEventListener('error', () => img.remove(), { once: true }); box.append(img);
    }
    return box;
  }
  function feedMeta(item, role) {
    const m = meta(item.nickname, item.created_at, item.is_owner);
    m.classList.add('qa-feed-meta'); m.append(node('span', 'qa-feed-role', role)); return m;
  }
  function expandableText(value, key, actions = null, label = '查看更多') {
    const wrap = node('div', 'qa-expandable'), text = markdownBody(value, 'qa-feed-text is-collapsed');
    text.id = 'text-' + key;
    let expanded = false;
    const toggle = button(label, () => {
      expanded = !expanded; text.classList.toggle('is-collapsed', !expanded);
      toggle.textContent = expanded ? '收起' : label; toggle.setAttribute('aria-expanded', String(expanded));
    }, 'qa-expand-toggle');
    toggle.setAttribute('aria-controls', text.id); toggle.setAttribute('aria-expanded', 'false'); toggle.hidden = true;
    wrap.append(text);
    (actions || wrap).append(toggle);
    function measure() {
      if (expanded || !text.clientWidth) return;
      const limit = parseFloat(getComputedStyle(text).lineHeight) * 6;
      toggle.hidden = text.scrollHeight <= limit + 1;
      if (toggle.hidden) {
        text.style.removeProperty('--qa-preview-height');
        return;
      }
      const top = text.getBoundingClientRect().top;
      const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      let cutoff = limit;
      for (let part = walker.nextNode(); part; part = walker.nextNode()) {
        range.selectNodeContents(part);
        for (const line of range.getClientRects()) {
          if (line.height && line.bottom - top > limit) {
            cutoff = Math.min(cutoff, Math.floor(line.top - top));
          }
        }
      }
      if (cutoff > 0) text.style.setProperty('--qa-preview-height', cutoff + 'px');
    }
    if (window.ResizeObserver) { const observer = new ResizeObserver(measure); observer.observe(text); feedCleanups.push(() => observer.disconnect()); }
    requestAnimationFrame(measure); return wrap;
  }
  function refreshAnswerLikes(controls) {
    if (!controls.length) return;
    rpc('like_status', { p_ids: controls.map(control => control.id), p_type: 'answer' }).then(rows => {
      const byId = new Map(rows.map(row => [row.id, row]));
      controls.forEach(control => control.hydrate(byId.get(control.id)));
    }).catch(() => {
      // A visitor can still retry the status lookup by pressing the like button.
    });
  }
  function showWechatShareNotice() {
    if ($('.qa-wechat-share')) return;
    const notice = node('div', 'qa-wechat-share');
    notice.append(node('span', '', '点右上角「···」，选择「发送给朋友」。'));
    notice.append(button('知道了', () => notice.remove()));
    root.append(notice);
    notice.firstChild.setAttribute('role', 'status');
  }
  function showManualShareValue(container, value, instructions, label) {
    const field = node('input');
    field.value = value; field.readOnly = true;
    field.setAttribute('aria-label', label);
    container.replaceChildren(node('span', '', instructions), field);
    field.focus(); field.select();
  }
  function showMobileShare(url, shareTitle) {
    if ($('#qa-share-sheet')) return;
    const sheet = node('dialog', 'qa-share-sheet'); sheet.id = 'qa-share-sheet';
    sheet.setAttribute('aria-labelledby', 'qa-share-title');
    const title = node('h2', '', '分享这条回答'); title.id = 'qa-share-title';
    const options = node('div', 'qa-share-options');
    const status = node('div', 'qa-share-status'); status.setAttribute('role', 'status');
    function dismiss() {
      if (typeof sheet.close === 'function' && sheet.open) sheet.close();
      sheet.remove();
    }
    async function copyLink(forWechat = false) {
      try {
        await navigator.clipboard.writeText(url.href);
        status.textContent = forWechat ? '链接已复制。打开微信聊天，粘贴后发送。' : '链接已复制';
      } catch (_) {
        showManualShareValue(status, url.href, forWechat ? '长按复制链接，再到微信聊天里发送。' : '长按复制链接', '分享链接');
      }
    }
    async function shareLinkWithSystem() {
      if (typeof navigator.share === 'function') {
        status.textContent = '请在系统分享菜单里选择微信。';
        try {
          await navigator.share({ url: url.href, title: shareTitle });
          dismiss();
          return;
        } catch (error) {
          if (error.name === 'AbortError') { status.replaceChildren(); return; }
        }
      }
      await copyLink(true);
    }
    const send = button('分享到微信', () => {
      if (!wechat) return shareLinkWithSystem();
      if (location.href === url.href) { dismiss(); showWechatShareNotice(); return; }
      try { sessionStorage.setItem(wechatShareKey, url.href); }
      catch (_) { return copyLink(true); }
      location.assign(url.href);
    }, 'qa-primary');
    options.append(send, button('复制链接', () => copyLink()), button('取消', dismiss));
    sheet.append(title, options, status); root.append(sheet);
    sheet.addEventListener('close', () => sheet.remove(), { once: true });
    if (typeof sheet.showModal === 'function') sheet.showModal();
    else { sheet.setAttribute('open', ''); send.focus(); }
  }
  function questionSummary(value) {
    const line = String(value || '').split('\n').find(part => part.trim()) || '';
    const plain = line.trim().replace(/^#{1,3}\s+/, '').replace(/\*\*([^*]+)\*\*/g, '$1');
    const end = /[。！？!?]|\.(?=\s|$)/.exec(plain);
    return end ? plain.slice(0, end.index + end[0].length) : plain;
  }
  function questionLink(id) {
    if (sharePreviewIds.has(id)) return new URL('/qa/share/v3/' + id + '/', location.origin);
    const url = new URL('/qa/', location.origin);
    url.searchParams.set('id', id);
    return url;
  }
  function questionCardTitle(question) {
    const opening = questionSummary(question.body) || question.title || '查看问题';
    const chars = Array.from(opening);
    const titleLimit = 28;
    let heading = opening;
    if (chars.length > titleLimit) {
      const prefix = chars.slice(0, titleLimit + 1).join('');
      const pause = /[，,；;：:][^，,；;：:]*$/.exec(prefix);
      heading = pause && pause.index >= titleLimit - 3
        ? prefix.slice(0, pause.index).trimEnd()
        : chars.slice(0, titleLimit).join('').trimEnd();
    }
    return heading.replace(/[，,；;：:]\s*$/, '') + '｜猎头问答';
  }
  function addAnswerActions(row, item, question, commentButton) {
    const feedback = node('div', 'qa-action-feedback'); feedback.setAttribute('role', 'status');
    row.after(feedback);
    let vote = null;
    function showVote(value) {
      if (!value) return;
      vote = value;
      like.textContent = (vote.liked ? '已赞' : '赞') + (vote.count ? ' ' + vote.count : '');
      like.setAttribute('aria-pressed', String(vote.liked));
    }
    const like = button('赞', async () => {
      like.disabled = true;
      feedback.replaceChildren();
      try {
        await visitorSession();
        if (!vote) {
          const [initial] = await rpc('like_status', { p_ids: [item.id], p_type: 'answer' });
          if (!initial) throw new Error('这条内容暂不可见，请刷新页面。');
          showVote(initial);
        }
        const saved = await rpc('set_like', { p_id: item.id, p_type: 'answer', p_liked: !vote.liked });
        if (!saved) throw new Error('这条内容暂不可见，请刷新页面。');
        showVote(saved);
      } catch (error) { feedback.textContent = errorText(error); }
      finally { like.disabled = false; }
    }, 'qa-inline-action');
    like.setAttribute('aria-pressed', 'false');
    const shareWrap = node('span', 'qa-share-option');
    const copied = node('span', 'qa-share-copied'); copied.setAttribute('role', 'status');
    let copiedTimer;
    const share = button('分享', async () => {
      const url = questionLink(question.id);
      url.searchParams.set('answer', item.id);
      if (wechat || matchMedia('(max-width: 767px), (pointer: coarse)').matches) {
        showMobileShare(url, questionCardTitle(question));
        return;
      }
      try {
        await navigator.clipboard.writeText(url.href);
        feedback.replaceChildren();
        copied.textContent = '链接已复制';
        clearTimeout(copiedTimer);
        copiedTimer = setTimeout(() => { copied.textContent = ''; }, 2500);
      } catch (_) {
        showManualShareValue(feedback, url.href, '复制链接', '分享链接');
      }
    }, 'qa-inline-action');
    commentButton.classList.add('qa-inline-action');
    shareWrap.append(share, copied);
    row.append(like, commentButton, shareWrap);
    return { id: item.id, hydrate(value) { if (!vote && !like.disabled) showVote(value); } };
  }
  function adminActions(value, type, viewer, host, management) {
    const controls = node('div', 'qa-feed-actions qa-admin-actions'), feedback = node('div'); feedback.setAttribute('role', 'status');
    let currentView = viewer, panel = null;
    controls.append(node('span', 'qa-state', { pending: '待审核', published: '已公开', hidden: '已隐藏' }[value.status] || ''));
    const edit = button('编辑', () => {
      if (panel) return;
      panel = node('form', 'qa-form qa-edit-panel'); panel.method = 'post';
      const label = node('label', '', type === 'question' ? '编辑提问' : '编辑回答'), input = node('textarea');
      input.id = 'edit-' + value.id; input.maxLength = 6000; input.required = true; input.value = value.body; label.htmlFor = input.id;
      const actions = node('div', 'qa-actions'), save = node('button', 'qa-primary', '保存'); save.type = 'submit';
      function close() { const editor = window.HRQARich && window.HRQARich.get(input); if (editor) editor.destroy(); panel.remove(); panel = null; currentView.hidden = false; edit.disabled = false; }
      actions.append(save, button('取消', close)); panel.append(label, input, actions); host.insertBefore(panel, controls);
      markdownTools(input); currentView.hidden = true; edit.disabled = true; focusEditor(input);
      panel.addEventListener('submit', event => {
        event.preventDefault(); if (!panel.reportValidity() || !validateEditors(panel)) return;
        const nextBody = input.value, original = value.body;
        if (nextBody === original) { close(); return; }
        busy(panel, async () => {
          try {
            await rpc('admin_edit', { p_id: value.id, p_type: type, p_body: nextBody, p_original_body: original });
            const nextView = expandableText(nextBody, value.id); currentView.replaceWith(nextView); currentView = nextView; value.body = nextBody;
            close(); message(feedback, '已保存，刷新主页可查看更新。');
          } catch (error) { message(feedback, errorText(error), true); }
        });
      });
    }, 'qa-feed-action'); controls.append(edit);
    async function moderate(status) {
      if (panel) { message(feedback, '请先保存或取消当前编辑。', true); return; }
      await busy(controls, async () => {
        try { await rpc('admin_moderate', { p_id: value.id, p_type: type, p_status: status }); await management.reload(); }
        catch (error) { message(feedback, errorText(error), true); }
      });
    }
    if (value.status !== 'published') controls.append(button('审核通过', () => moderate('published'), 'qa-feed-action'));
    if (value.status !== 'hidden') controls.append(button('隐藏', () => moderate('hidden'), 'qa-feed-action'));
    host.append(controls, feedback);
  }
  function feedQuestion(item, initial = null, management = null) {
    const box = node('article', 'qa-feed-post'); box.id = 'question-' + item.id; box.setAttribute('aria-label', item.nickname + '的提问');
    const row = node('div', 'qa-feed-row'), content = node('div', 'qa-feed-content');
    row.append(avatar(false), content); box.append(row);
    content.append(feedMeta(item, item.kind === 'article' ? '文章：' : '提问：'));
    const actions = node('div', management ? 'qa-feed-actions' : 'qa-public-actions qa-question-actions');
    const questionView = expandableText(item.kind === 'article' ? item.title : item.body, item.id,
      management ? null : actions, management ? '查看更多' : '显示更多');
    content.append(questionView);
    if (management && item.kind !== 'article') adminActions(item, 'question', questionView, content, management);
    const answers = node('div', 'qa-feed-answers'), state = node('div'), formHost = node('div', 'qa-feed-form');
    state.setAttribute('role', 'status'); formHost.hidden = true;
    let formMade = false;
    function ensureForm() {
      if (!formMade) { commentForm(formHost, { id: item.id, formId: 'qa-answer-' + item.id, management: !!management, adminTarget: management && item.kind !== 'article' ? { id: item.id, type: 'question', status: item.status } : null }, answers, management ? management.reload : null); formMade = true; }
      formHost.hidden = false; participate.setAttribute('aria-expanded', 'true');
      participate.textContent = '收起输入框';
    }
    const participate = button(management ? '回复' : '我来回答', () => {
      if (!formHost.hidden) {
        formHost.hidden = true; participate.setAttribute('aria-expanded', 'false');
        participate.textContent = management ? '回复' : '我来回答';
      } else {
        ensureForm();
        focusEditor($('textarea', formHost));
      }
    }, 'qa-feed-action');
    formHost.id = 'discussion-form-' + item.id;
    participate.setAttribute('aria-controls', formHost.id);
    participate.setAttribute('aria-expanded', 'false');
    actions.append(participate);
    if (management) content.append(answers, state, actions, formHost);
    else content.append(actions, formHost, answers, state);
    const renderedAnswers = new Set(), replyGroups = new Map();
    let messages = [], count = 0;
    const moreAnswers = button('查看更多回答', async () => {
      moreAnswers.disabled = true;
      try {
        const data = await rpc(management ? 'admin_thread' : 'get_thread', { p_id: item.id, p_offset: messages.length });
        if (data) {
          const ids = new Set(messages.map(m => m.id));
          data.messages.forEach(m => { if (!ids.has(m.id)) messages.push(m); }); count = data.message_count;
          drawAnswers(); state.replaceChildren();
        } else { moreAnswers.hidden = true; message(state, '该问题暂不可见，请刷新页面。'); }
      } catch (error) { message(state, errorText(error), true); }
      finally { moreAnswers.disabled = false; }
    }, 'qa-feed-action');
    if (management) content.insertBefore(moreAnswers, actions);
    else content.append(moreAnswers);
    moreAnswers.hidden = true;
    function drawAnswers() {
      const byId = new Map(messages.map(m => [m.id, m]));
      const answerLikes = [];
      messages.forEach(m => {
        if (renderedAnswers.has(m.id)) return;
        const answer = node('div', 'qa-feed-row qa-feed-answer'), body = node('div', 'qa-feed-content');
        const parent = byId.get(m.parent_id);
        const replyGroup = management ? null : replyGroups.get(m.parent_id);
        const role = !m.parent_id ? '回答：' : !management && parent ? '回复 ' + parent.nickname + '：' : '回复：';
        answer.append(avatar(m.is_owner), body); body.append(feedMeta(m, role));
        if (management && parent) body.append(node('div', 'qa-quote', '回复 ' + parent.nickname + '：' + parent.body.slice(0, 120)));
        const answerTools = management ? null : node('div', 'qa-public-actions');
        const answerView = expandableText(m.body, m.id, answerTools, management ? '查看更多' : '显示更多'); body.append(answerView);
        if (management) {
          adminActions(m, 'comment', answerView, body, management);
          body.append(button('回复', () => { ensureForm(); answers.setReply(m); }, 'qa-feed-action'));
        } else {
          answer.id = 'answer-' + m.id;
          body.append(answerTools);
          const inlineHost = node('div');
          inlineHost.id = 'inline-comment-' + m.id;
          inlineHost.hidden = true;
          const reply = button('评论', () => {
            if (!inlineHost.firstChild) {
              commentForm(inlineHost, {
                id: item.id, inlineParent: m.id, formId: 'comment-body-' + m.id,
              }, null, null);
            }
            inlineHost.hidden = !inlineHost.hidden;
            reply.setAttribute('aria-expanded', String(!inlineHost.hidden));
            if (!inlineHost.hidden) $('textarea', inlineHost).focus();
          });
          reply.setAttribute('aria-controls', inlineHost.id);
          reply.setAttribute('aria-expanded', 'false');
          answerLikes.push(addAnswerActions(answerTools, m, item, reply));
          body.append(inlineHost);
        }
        if (replyGroup) {
          answer.classList.add('qa-answer-reply');
          replyGroup.append(answer);
          replyGroups.set(m.id, replyGroup);
        } else {
          answers.append(answer);
          if (!management) {
            const group = node('div', 'qa-answer-replies');
            body.append(group);
            replyGroups.set(m.id, group);
          }
        }
        renderedAnswers.add(m.id);
      });
      for (let i = 0; i < answerLikes.length; i += 100) refreshAnswerLikes(answerLikes.slice(i, i + 100));
      moreAnswers.hidden = messages.length >= count;
    }
    async function loadAnswers() {
      if (!box.isConnected) return;
      state.textContent = '正在加载回答…'; state.className = 'qa-note';
      try {
        let promise = threadCache.get(item.id);
        if (!promise) { promise = rpc('get_thread', { p_id: item.id }); threadCache.set(item.id, promise); }
        const data = await promise;
        if (!box.isConnected) return;
        if (!data) { message(state, '该问题暂不可见，请刷新页面。'); return; }
        messages = data.messages; count = data.message_count; drawAnswers(); state.replaceChildren();
      } catch (error) {
        threadCache.delete(item.id); message(state, errorText(error), true);
        state.append(button('重新加载回答', loadAnswers, 'qa-feed-action'));
      }
    }
    if (initial) { messages = initial.messages; count = initial.message_count; drawAnswers(); }
    else if (item.comment_count > 0) {
      if (window.IntersectionObserver) {
        const observer = new IntersectionObserver(entries => {
          if (entries.some(e => e.isIntersecting)) { observer.disconnect(); queueAnswers(loadAnswers); }
        }, { rootMargin: '400px' }); observer.observe(box); feedCleanups.push(() => observer.disconnect());
      } else queueAnswers(loadAnswers);
    }
    return box;
  }
  function questionSearch(getPage, onSubmit, currentTerm) {
    const trigger = $('#qa-search-open'), dialog = $('#qa-search-dialog');
    const field = $('#qa-search-input'), preview = $('#qa-search-preview');
    const title = $('#qa-search-preview-title'), status = $('#qa-search-status');
    const showAll = $('#qa-search-all');
    let timer, revision = 0;
    function readQuery() { return field.value.trim().slice(0, 80); }
    function update(delay = 0) {
      clearTimeout(timer);
      const version = ++revision, query = readQuery();
      title.textContent = query ? '匹配的公开问题' : '最近公开问题';
      preview.replaceChildren();
      status.textContent = '正在搜索…';
      showAll.hidden = true;
      timer = setTimeout(async () => {
        try {
          const matches = await getPage(1, query);
          if (version !== revision) return;
          matches.slice(0, 5).forEach(item => {
            const link = node('a', 'qa-search-hit');
            link.href = questionLink(item.id).href;
            const heading = item.title || questionSummary(item.body) || '查看问题';
            const body = String(item.body || '').replace(/^#{1,3}\s+/gm, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
            const position = query ? body.toLowerCase().indexOf(query.toLowerCase()) : -1;
            const start = Math.max(0, position - 18);
            const snippet = (start ? '…' : '') + body.slice(start, start + 130);
            link.append(node('span', 'qa-search-hit-title', heading));
            if (snippet && snippet !== heading) link.append(node('span', 'qa-search-snippet', snippet));
            preview.append(link);
          });
          status.textContent = matches.length ? '' : query ? '没有找到包含这个关键词的公开问题。' : '暂时还没有公开问题。';
          showAll.hidden = !query || matches.length <= 5;
        } catch (_) {
          if (version === revision) status.textContent = '搜索暂时不可用，请稍后再试。';
        }
      }, delay);
    }
    trigger.addEventListener('click', () => {
      field.value = currentTerm();
      dialog.showModal(); field.select(); update();
    });
    $('#qa-search-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault(); dialog.close();
    });
    dialog.addEventListener('close', () => { clearTimeout(timer); revision++; trigger.focus(); });
    field.addEventListener('input', () => update(220));
    $('#qa-search-form').addEventListener('submit', event => {
      event.preventDefault(); const query = readQuery(); dialog.close(); onSubmit(query);
    });
    return term => { trigger.textContent = term || '输入关键词寻找类似问题'; };
  }
  async function questionList() {
    const list = $('#qa-list'), feedback = $('#qa-list-feedback'), pager = $('#qa-pagination');
    const previous = $('#qa-prev'), next = $('#qa-next'), pageLabel = $('#qa-page-label');
    const params = new URLSearchParams(location.search);
    let term = (params.get('q') || '').trim().slice(0, 80);
    let page = Math.max(1, Math.min(5000, Number.parseInt(params.get('page'), 10) || 1));
    let loading = false; const pages = new Map();
    const updateSearch = questionSearch(getPage, query => load(1, true, query), () => term);
    updateSearch(term);

    function getPage(n, query) {
      const key = JSON.stringify([query, n]);
      const args = { p_offset: (n - 1) * 20 };
      if (query) args.p_query = query;
      if (!pages.has(key)) {
        if (pages.size >= 40) pages.delete(pages.keys().next().value);
        const request = rpc(query ? 'search_questions' : 'list_questions', args).catch(error => {
          if (pages.get(key) === request) pages.delete(key);
          throw error;
        });
        pages.set(key, request);
      }
      return pages.get(key);
    }
    async function load(target = page, scroll = false, query = term) {
      if (loading) return;
      loading = true;
      const oldPrevious = previous.disabled, oldNext = next.disabled;
      previous.disabled = true; next.disabled = true;
      try {
        let data = await getPage(target, query);
        if (!data.length && target > 1) { target = 1; data = await getPage(target, query); }
        page = target; term = query; updateSearch(term);
        feedCleanups.splice(0).forEach(cleanup => cleanup()); answerJobs.splice(0); list.replaceChildren();
        data.forEach(item => list.append(feedQuestion(item)));
        feedback.replaceChildren();
        if (term) {
          const result = node('div', 'qa-search-result');
          result.append(node('span', '', '搜索「' + term + '」'));
          result.append(button('清除搜索', () => load(1, false, ''), 'qa-feed-action'));
          feedback.append(result);
        }
        if (!data.length) list.append(node('p', 'qa-empty', term ? '没有找到包含这个关键词的公开问题。' : '暂时还没有公开问题，欢迎留下你的问题。'));
        const url = new URL(location.href);
        page > 1 ? url.searchParams.set('page', page) : url.searchParams.delete('page');
        term ? url.searchParams.set('q', term) : url.searchParams.delete('q');
        history.replaceState(null, '', url);
        previous.disabled = page === 1; pageLabel.textContent = '第 ' + page + ' 页';
        let hasNext = false;
        if (data.length === 20) {
          try { hasNext = (await getPage(page + 1, term)).length > 0; }
          catch (_) { hasNext = true; }
        }
        next.disabled = !hasNext; pager.hidden = page === 1 && !hasNext;
        if (scroll) feedback.scrollIntoView({ block: 'start' });
      } catch (error) {
        previous.disabled = oldPrevious; next.disabled = oldNext;
        message(feedback, errorText(error), true);
        feedback.append(button('重新加载', () => load(target, scroll, query), 'qa-feed-action'));
      } finally { loading = false; }
    }
    previous.addEventListener('click', () => load(page - 1, true));
    next.addEventListener('click', () => load(page + 1, true));
    const form = $('#qa-question-form'), feedbackForm = $('#qa-question-feedback');
    const questionBody = $('[name=body]', form), questionButton = $('[type=submit]', form);
    markdownTools(questionBody);
    function syncQuestionButton() { questionButton.disabled = !hasEditorText(questionBody); }
    questionBody.addEventListener('input', syncQuestionButton);
    syncQuestionButton();
    form.addEventListener('submit', event => {
      event.preventDefault(); if (!form.reportValidity() || !validateEditors(form)) return;
      const body = $('[name=body]', form).value.trim();
      if (!body) { message(feedbackForm, '请填写你的问题。', true); return; }
      const compact = body.replace(/\s+/g, ' ');
      const beginning = compact.split(/[。？！?!]/)[0] || compact;
      const chars = Array.from(beginning);
      const title = chars.slice(0, 60).join('') + (chars.length > 60 ? '…' : '');
      questionButton.textContent = '提交中…'; form.setAttribute('aria-busy', 'true');
      busy(form, async () => {
        feedbackForm.replaceChildren();
        try {
          const name = await visitor();
          await rpc('submit_question', { p_title: title, p_body: body, p_nickname: name });
          setEditorValue(questionBody, '');
          message(feedbackForm, '问题已提交，回答后会显示在下方。');
        } catch (error) { message(feedbackForm, errorText(error), true); }
      }).finally(() => {
        questionButton.textContent = '提交问题'; form.setAttribute('aria-busy', 'false'); syncQuestionButton();
      });
    });
    await load();
  }
  async function thread(id) {
    const content = $('#qa-thread-content'), feedback = $('#qa-thread-feedback');
    try {
      const data = await rpc('get_thread', { p_id: id });
      if (!data) { message(feedback, '该问题尚未公开或不存在。'); return; }
      const title = questionCardTitle(data);
      document.title = title;
      const previewTitle = document.querySelector('meta[property="og:title"]');
      if (previewTitle) previewTitle.content = title;
      const hash = location.hash;
      const permalinkAnswer = new URLSearchParams(location.search).get('answer');
      const replyId = permalinkAnswer || (hash.startsWith('#answer-') ? hash.slice(8) : '');
      if (uuidPattern.test(replyId)) {
        while (!data.messages.some(item => item.id === replyId) && data.messages.length < data.message_count) {
          const more = await rpc('get_thread', { p_id: id, p_offset: data.messages.length });
          const seen = new Set(data.messages.map(item => item.id));
          const additional = (more?.messages || []).filter(item => !seen.has(item.id));
          if (!additional.length) break;
          data.messages.push(...additional);
          data.message_count = more.message_count;
        }
      }
      content.append(feedQuestion(data, data));
      feedback.replaceChildren();
      if (replyId) requestAnimationFrame(() => document.getElementById('answer-' + replyId)?.scrollIntoView());
      if (wechat) {
        try {
          if (sessionStorage.getItem(wechatShareKey) === location.href) {
            sessionStorage.removeItem(wechatShareKey);
            showWechatShareNotice();
          }
        } catch (_) {
          // A recipient can still use the normal WeChat menu.
        }
      }
    } catch (error) { message(feedback, errorText(error), true); }
  }
  async function article() {
    const articlePath = root.dataset.articlePath || location.pathname;
    let path; try { path = decodeURI(articlePath); } catch (_) { path = articlePath; }
    path = path.replace(/index\.html$/, '').replace(/\/?$/, '/');
    const title = document.querySelector('.article-title')?.textContent.trim() || document.title.split('|')[0].trim();
    root.append(node('h2', '', '评论'), node('p', 'qa-muted', '欢迎交流。评论审核后公开，张振可以在这里回复你。'));
    const discussion = node('div'), list = node('div'), feedback = node('div'); feedback.setAttribute('role', 'status');
    discussion.append(feedback, list); root.append(discussion);
    async function load() {
      try { const data = await rpc('get_thread', { p_path: path }); discussionPager(list.parentNode, list, { path }, data); feedback.replaceChildren(); }
      catch (error) { message(feedback, errorText(error), true); }
    }
    commentForm(root, { path, title }, list, null); await load();
  }
  async function admin() {
    const login = $('#qa-login'), board = $('#qa-admin-board'), loginFeedback = $('#qa-login-feedback');
    const list = $('#qa-admin-list'), feedback = $('#qa-admin-feedback'), status = $('#qa-admin-status'), more = $('#qa-admin-more');
    let offset = 0, generation = 0; const shown = new Set();
    function showLogin() { board.hidden = true; login.hidden = false; }
    async function load(reset = true) {
      const current = reset ? ++generation : generation;
      if (reset) { offset = 0; shown.clear(); feedCleanups.splice(0).forEach(cleanup => cleanup()); list.replaceChildren(); }
      feedback.replaceChildren(); more.disabled = true;
      try {
        const items = await rpc('admin_queue', { p_status: status.value, p_offset: offset });
        if (current !== generation) return;
        const ids = Array.from(new Set(items.map(item => item.thread_id))).filter(id => !shown.has(id));
        const jobs = ids.map(id => { const placeholder = node('div', 'qa-note', '正在加载问答…'); list.append(placeholder); return { id, placeholder }; });
        for (let i = 0; i < jobs.length; i += 4) {
          await Promise.all(jobs.slice(i, i + 4).map(async ({ id, placeholder }) => {
            try {
              const thread = await rpc('admin_thread', { p_id: id });
              if (current !== generation) return;
              if (thread) { shown.add(id); placeholder.replaceWith(feedQuestion(thread, thread, { reload: () => load() })); }
              else placeholder.remove();
            } catch (error) { if (current === generation) { message(placeholder, errorText(error), true); placeholder.append(button('重试', () => load(), 'qa-feed-action')); } }
          }));
        }
        if (current !== generation) return;
        offset += items.length; more.hidden = items.length < 50;
        if (!items.length && !offset) list.append(node('p', 'qa-empty', '这里暂时没有内容。'));
      } catch (error) { if (current === generation) message(feedback, errorText(error), true); }
      finally { if (current === generation) more.disabled = false; }
    }
    async function verify() {
      const { data } = await client.auth.getSession();
      if (!data.session) { showLogin(); return; }
      if (!(await rpc('admin_status'))) {
        await client.auth.signOut(); showLogin(); message(loginFeedback, '这个账户还没有站长权限，请先完成后台授权。', true); return;
      }
      login.hidden = true; board.hidden = false; await load();
    }
    login.addEventListener('submit', event => {
      event.preventDefault();
      busy(login, async () => {
        try {
          const { error } = await client.auth.signInWithPassword({ email: $('[name=email]', login).value.trim(), password: $('[name=password]', login).value });
          if (error) throw error;
          $('[name=password]', login).value = ''; loginFeedback.replaceChildren(); await verify();
        } catch (error) { message(loginFeedback, errorText(error), true); }
      });
    });
    $('#qa-logout').addEventListener('click', async () => { generation++; await client.auth.signOut(); list.replaceChildren(); showLogin(); });
    $('#qa-refresh').addEventListener('click', () => load()); status.addEventListener('change', () => load()); more.addEventListener('click', () => load(false));
    try { await verify(); } catch (error) { showLogin(); message(loginFeedback, errorText(error), true); }
  }
  if (mode === 'questions') {
    root.addEventListener('copy', event => {
      if (event.target.closest?.('input, textarea, [contenteditable]')) return;
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || !selection.rangeCount) return;
      const range = selection.getRangeAt(0);
      if (Array.from(root.querySelectorAll('.qa-feed-text')).some(text => range.intersectsNode(text))) {
        event.preventDefault();
      }
    });
  }
  if (!client) { root.append(node('p', 'qa-feedback', '问答功能暂时未加载，请刷新后重试。')); return; }
  if (mode === 'admin') admin();
  else if (mode === 'article') article();
  else {
    const current = new URL(location.href);
    const id = root.dataset.threadId || current.searchParams.get('id');
    if (sharePreviewIds.has(id)) {
      const card = questionLink(id);
      if (current.pathname !== card.pathname) {
        current.searchParams.delete('id');
        card.search = current.search;
        card.hash = current.hash;
        location.replace(card.href);
        return;
      }
    }
    if (id) {
      $('#qa-home').hidden = true; $('#qa-thread').hidden = false;
      if (uuidPattern.test(id)) thread(id);
      else message($('#qa-thread-feedback'), '问题地址无效。', true);
    } else questionList();
  }
})();
