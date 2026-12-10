/* Minecraft Patch — complete product-page interactions. */
(() => {
  'use strict';
  const config = window.MINECRAFT_CONFIG || {};
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));
  const el = {
    dialog: $('#detailsDialog'),
    openButtons: [$('#openDetails'), $('#openDetailsSide')].filter(Boolean),
    closeButton: $('#closeDetails'),
    downloadButton: $('#downloadButton'),
    downloadButtonText: $('#downloadButtonText'),
    downloadStatus: $('#downloadStatus'),
    postDownload: $('#postDownload'),
    commentsSection: $('#commentsSection'),
    ratingLabel: $('#ratingLabel'),
    stars: $$('.star'),
    commentForm: $('#commentForm'),
    commentText: $('#commentText'),
    commentStatus: $('#commentStatus'),
    sendComment: $('#sendComment'),
    commentsList: $('#commentsList'),
    refreshComments: $('#refreshComments'),
    commentCount: $('#commentCount')
  };
  const state = {
    rating: 0,
    revealTimer: null,
    commentsLoading: false,
    commentSending: false,
    lastFocus: null
  };
  const MAX_COMMENT_LENGTH = 700;
  const REQUEST_TIMEOUT_MS = 12000;

  function httpsUrl(value, allowEmpty = false) {
    const raw = String(value || '').trim();
    if (!raw && allowEmpty) return '';
    try {
      const url = new URL(raw);
      return url.protocol === 'https:' ? url.href.replace(/\/$/, '') : '';
    } catch { return ''; }
  }
  function driveUrl(value) {
    try {
      const url = new URL(String(value || '').trim());
      if (url.protocol !== 'https:' || !['drive.google.com', 'docs.google.com'].includes(url.hostname)) return '';
      return url.href;
    } catch { return ''; }
  }
  const apiBase = httpsUrl(config.commentsApiBaseUrl, true);
  const downloadUrl = driveUrl(config.driveDownloadUrl || el.downloadButton?.href);

  function status(node, message, kind = 'info') {
    if (!node) return;
    node.textContent = message;
    node.dataset.state = kind;
  }
  function formatDate(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    try { return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(date); }
    catch { return date.toLocaleDateString('id-ID'); }
  }

  function openDialog() {
    if (!el.dialog) return;
    state.lastFocus = document.activeElement;
    el.dialog.classList.remove('is-minimized');
    if (typeof el.dialog.showModal === 'function') {
      if (!el.dialog.open) el.dialog.showModal();
    } else {
      el.dialog.setAttribute('open', '');
      el.dialog.setAttribute('role', 'dialog');
      el.dialog.setAttribute('aria-modal', 'true');
    }
    el.closeButton?.focus({ preventScroll: true });
  }
  function closeDialog() {
    if (!el.dialog) return;
    if (typeof el.dialog.close === 'function' && el.dialog.open) el.dialog.close();
    else el.dialog.removeAttribute('open');
    el.dialog.classList.remove('is-minimized');
    if (state.lastFocus instanceof HTMLElement) state.lastFocus.focus({ preventScroll: true });
  }
  el.openButtons.forEach(button => button.addEventListener('click', openDialog));
  el.closeButton?.addEventListener('click', closeDialog);
  el.dialog?.addEventListener('click', event => {
    if (event.target === el.dialog) closeDialog();
  });
  el.dialog?.addEventListener('close', () => el.dialog.classList.remove('is-minimized'));

  function updateRating(value) {
    const n = Number(value);
    state.rating = Number.isInteger(n) && n >= 1 && n <= 5 ? n : 0;
    el.stars.forEach(star => {
      const score = Number(star.dataset.rating);
      star.classList.toggle('active', score <= state.rating);
      star.setAttribute('aria-pressed', String(score === state.rating));
    });
    if (el.ratingLabel) el.ratingLabel.textContent = state.rating ? `${state.rating} dari 5 bintang dipilih` : 'Belum memilih rating';
  }
  el.stars.forEach(star => star.addEventListener('click', () => updateRating(star.dataset.rating)));

  function revealFeedback() {
    if (el.postDownload) el.postDownload.hidden = false;
    if (el.commentsSection) el.commentsSection.hidden = false;
    el.dialog?.classList.add('is-minimized');
    el.postDownload?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    void loadComments();
  }
  el.downloadButton?.addEventListener('click', event => {
    if (!downloadUrl) {
      event.preventDefault();
      status(el.downloadStatus, 'Link Google Drive belum valid. Periksa js/config.js.', 'error');
      return;
    }
    // Biarkan anchor membuka tab langsung dari gesture pengguna agar tidak diblokir browser.
    el.downloadButton.href = downloadUrl;
    el.downloadButton.setAttribute('aria-busy', 'true');
    el.downloadButton.classList.add('is-loading');
    if (el.downloadButtonText) el.downloadButtonText.textContent = 'MEMBUKA GOOGLE DRIVE…';
    status(el.downloadStatus, 'Google Drive sedang dibuka di tab baru…', 'loading');
    if (state.revealTimer !== null) clearTimeout(state.revealTimer);
    state.revealTimer = setTimeout(() => {
      el.downloadButton.removeAttribute('aria-busy');
      el.downloadButton.classList.remove('is-loading');
      if (el.downloadButtonText) el.downloadButtonText.textContent = 'LINK DRIVE DIBUKA';
      status(el.downloadStatus, 'Cek tab Google Drive. Website tidak dapat membaca status unduhan selesai.', 'success');
      revealFeedback();
      state.revealTimer = null;
    }, 850);
  });

  function emptyComments(message, kind = 'info') {
    if (!el.commentsList) return;
    const p = document.createElement('p');
    p.className = 'empty-comments';
    p.textContent = message;
    p.dataset.state = kind;
    el.commentsList.replaceChildren(p);
  }
  function renderComments(items) {
    if (!el.commentsList) return;
    const list = Array.isArray(items) ? items.slice(-50) : [];
    if (!list.length) {
      emptyComments('Belum ada komentar. Jadilah yang pertama memberi masukan.');
      return;
    }
    const fragment = document.createDocumentFragment();
    list.forEach(item => {
      const article = document.createElement('article');
      article.className = 'comment-item';
      const meta = document.createElement('div');
      meta.className = 'comment-meta';
      const author = document.createElement('strong');
      author.textContent = String(item?.author?.login || 'GitHub user').slice(0, 80);
      const time = document.createElement('time');
      time.textContent = formatDate(item?.createdAt);
      if (item?.createdAt) time.dateTime = String(item.createdAt);
      meta.append(author, time);
      const body = document.createElement('p');
      body.className = 'comment-body';
      body.textContent = String(item?.body || '').slice(0, MAX_COMMENT_LENGTH);
      article.append(meta, body);
      fragment.append(article);
    });
    el.commentsList.replaceChildren(fragment);
  }

  async function requestJson(url, options = {}) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
        cache: 'no-store',
        credentials: 'omit',
        headers: {
          Accept: 'application/json',
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          ...(options.headers || {})
        }
      });
      let data;
      try { data = await response.json(); }
      catch { throw new Error('Server mengirim respons yang tidak valid.'); }
      if (!response.ok) {
        const message = typeof data?.error === 'string' ? data.error : `Permintaan gagal (HTTP ${response.status}).`;
        throw new Error(message.slice(0, 220));
      }
      return data;
    } catch (error) {
      if (error?.name === 'AbortError') throw new Error('Koneksi terlalu lama. Coba lagi.');
      if (error instanceof TypeError) throw new Error('Tidak bisa terhubung ke server komentar. Periksa koneksi internet.');
      throw error;
    } finally { clearTimeout(timeout); }
  }

  async function loadComments() {
    if (!el.commentsList || state.commentsLoading) return;
    if (!apiBase) {
      emptyComments('Komentar belum aktif. Deploy backend komentar, lalu isi URL Worker pada js/config.js.');
      return;
    }
    state.commentsLoading = true;
    if (el.refreshComments) el.refreshComments.disabled = true;
    emptyComments('Memuat komentar…', 'loading');
    try {
      const data = await requestJson(`${apiBase}/api/comments`);
      renderComments(Array.isArray(data?.comments) ? data.comments : []);
    } catch (error) {
      emptyComments(`Komentar belum dapat dimuat: ${error.message}`, 'error');
    } finally {
      state.commentsLoading = false;
      if (el.refreshComments) el.refreshComments.disabled = false;
    }
  }

  function updateCount() {
    if (el.commentText && el.commentCount) el.commentCount.textContent = `${el.commentText.value.length}/${MAX_COMMENT_LENGTH}`;
  }
  el.commentText?.addEventListener('input', updateCount);
  updateCount();

  el.commentForm?.addEventListener('submit', async event => {
    event.preventDefault();
    if (state.commentSending) return;
    const message = String(el.commentText?.value || '').trim();
    if (!message && !state.rating) {
      status(el.commentStatus, 'Tulis komentar atau pilih rating terlebih dahulu.', 'error');
      return;
    }
    if (message.length > MAX_COMMENT_LENGTH) {
      status(el.commentStatus, `Komentar maksimal ${MAX_COMMENT_LENGTH} karakter.`, 'error');
      return;
    }
    if (!apiBase) {
      status(el.commentStatus, 'Backend belum disambungkan. Rating dan komentar belum dapat disimpan.', 'error');
      return;
    }

    const parts = [];
    if (state.rating) parts.push(`Rating: ${state.rating}/5`);
    if (message) parts.push(message);
    state.commentSending = true;
    if (el.sendComment) {
      el.sendComment.disabled = true;
      el.sendComment.setAttribute('aria-busy', 'true');
      el.sendComment.textContent = 'MENGIRIM…';
    }
    status(el.commentStatus, 'Mengirim ke GitHub Discussions…', 'loading');
    try {
      await requestJson(`${apiBase}/api/comments`, { method: 'POST', body: JSON.stringify({ body: parts.join('\n\n') }) });
      if (el.commentText) el.commentText.value = '';
      updateCount();
      updateRating(0);
      status(el.commentStatus, 'Berhasil dikirim. Komentar sedang diperbarui.', 'success');
      await loadComments();
    } catch (error) {
      status(el.commentStatus, error.message, 'error');
    } finally {
      state.commentSending = false;
      if (el.sendComment) {
        el.sendComment.disabled = false;
        el.sendComment.removeAttribute('aria-busy');
        el.sendComment.innerHTML = 'KIRIM <span aria-hidden="true">↗</span>';
      }
    }
  });
  el.refreshComments?.addEventListener('click', () => void loadComments());
  window.addEventListener('pageshow', () => {
    el.downloadButton?.removeAttribute('aria-busy');
    el.downloadButton?.classList.remove('is-loading');
  });
})();
