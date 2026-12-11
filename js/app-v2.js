import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore, collection, doc, query, orderBy, onSnapshot, addDoc,
  serverTimestamp, writeBatch, updateDoc, deleteDoc, getDocs
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

window.__DRIVER_CATALOG_READY__ = true;

const firebaseConfig = {
  apiKey: "AIzaSyCQ_u2w88Umtxzzo3WYxUgQz2-Nh0a5LqI",
  authDomain: "drive-download-da678.firebaseapp.com",
  projectId: "drive-download-da678",
  storageBucket: "drive-download-da678.firebasestorage.app",
  messagingSenderId: "463643669733",
  appId: "1:463643669733:web:58e130d1cc01d3723a900c",
  measurementId: "G-JB57GWDJ12"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const $ = (id) => document.getElementById(id);

const DEFAULT_GAME = {
  id: "default-minecraft-patch",
  name: "Minecraft Patch",
  category: "Game Android",
  description: "Minecraft Patch untuk Android. Buka sumber file melalui Google Drive. File tidak dipasang otomatis.",
  apkDriveUrl: "https://drive.google.com/file/d/1FkyTTyPg881rIC90db9f-4jxf2dVyTTR/view?usp=drivesdk",
  iconDriveUrl: "",
  imageDriveUrl: "",
  local: true
};

const originalMinecraftTile = $("minecraftTile")?.cloneNode(true) || null;
let games = [DEFAULT_GAME];
let activeGame = DEFAULT_GAME;
let currentUser = null;
let authError = null;
let catalogUnsubscribe = null;
let reviewUnsubscribe = null;
let wizardMode = "create";
let wizardGame = null;
let wizardSteps = [1, 2, 3];
let wizardStepIndex = 0;
let chosenRating = 0;
let isPublishing = false;
const taskItems = new Map();

const authPromise = signInAnonymously(auth)
  .then((credential) => {
    currentUser = credential.user;
    updateAuthStatus();
    refreshOwnerActions();
    return currentUser;
  })
  .catch((error) => {
    authError = error;
    updateAuthStatus();
    refreshOwnerActions();
    console.warn("Firebase Anonymous Auth belum tersedia:", error);
    return null;
  });

function updateAuthStatus() {
  const status = $("accountStatus");
  if (!status) return;
  status.textContent = currentUser
    ? "IDENTITAS PENGUNJUNG AKTIF"
    : "KONTRIBUSI PERLU AKTIVASI FIREBASE AUTH";
}

function driveInfo(value) {
  try {
    const url = new URL(String(value || "").trim());
    if (!["drive.google.com", "drive.usercontent.google.com"].includes(url.hostname.toLowerCase())) return null;
    const parts = url.pathname.split("/");
    let id = url.searchParams.get("id");
    if (!id) {
      const dIndex = parts.indexOf("d");
      const folderIndex = parts.indexOf("folders");
      if (dIndex >= 0) id = parts[dIndex + 1];
      else if (folderIndex >= 0) id = parts[folderIndex + 1];
    }
    if (!id || id.length < 10) return null;
    return {
      id,
      url: url.href,
      preview: "https://drive.google.com/thumbnail?id=" + encodeURIComponent(id) + "&sz=w1200"
    };
  } catch {
    return null;
  }
}

function driveInfos(value) {
  return String(value || "")
    .split(/[\n,]+/)
    .map((item) => driveInfo(item.trim()))
    .filter(Boolean);
}

function driveDownloadUrl(info) {
  return info ? "https://drive.google.com/uc?export=download&id=" + encodeURIComponent(info.id) : "";
}

function showToast(message, isError = false) {
  const el = $("globalToast");
  if (!el) return;
  el.textContent = message;
  el.className = isError ? "show error" : "show";
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => { el.className = ""; }, 4800);
}

function renderTaskTray() {
  const tray = $("taskTray");
  if (!tray) return;
  tray.replaceChildren();

  for (const [id, task] of taskItems.entries()) {
    const row = document.createElement("div");
    row.className = "task-item " + task.state;

    const message = document.createElement("p");
    message.textContent = task.message;
    row.append(message);

    if (task.action) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = task.actionLabel || "TUTUP";
      button.addEventListener("click", () => {
        if (task.action === "retry-wizard") {
          taskItems.delete(id);
          renderTaskTray();
          showWizard();
          $("saveGameStatus").textContent = task.message;
          $("saveGameStatus").className = "save-status error";
        } else {
          taskItems.delete(id);
          renderTaskTray();
        }
      });
      row.append(button);
    }
    tray.append(row);
  }

  tray.hidden = taskItems.size === 0;
}

function setTask(id, message, state = "pending", action = null, actionLabel = "") {
  taskItems.set(id, { message, state, action, actionLabel });
  renderTaskTray();
}

function clearTask(id) {
  taskItems.delete(id);
  renderTaskTray();
}

function createDefaultCard() {
  if (!originalMinecraftTile) return null;
  const card = originalMinecraftTile.cloneNode(true);
  card.removeAttribute("id");
  card.dataset.gameId = DEFAULT_GAME.id;
  card.dataset.localGame = "true";
  const hint = card.querySelector(".tile-info small");
  if (hint) hint.textContent = "Patch Minecraft Android · Sumber file dan info rilis tersedia di halaman detail.";
  let meta = card.querySelector(".tile-meta");
  if (!meta) {
    meta = document.createElement("div");
    meta.className = "tile-meta";
    card.append(meta);
  }
  meta.replaceChildren();
  const version = document.createElement("span");
  version.className = "tile-version";
  version.textContent = "RILIS AWAL · VERSI BELUM DICANTUMKAN";
  const open = document.createElement("span");
  open.className = "tile-open";
  open.textContent = "BUKA DETAIL ↗";
  meta.append(version, open);
  return card;
}

function createCatalogCard(game) {
  if (game.local) return createDefaultCard();

  const card = document.createElement("article");
  card.className = "tile";
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.setAttribute("aria-label", "Detail " + game.name);
  card.dataset.gameId = game.id;

  const art = document.createElement("div");
  art.className = "tile-art app-art";

  const image = document.createElement("img");
  image.className = "tile-background";
  image.alt = "Gambar " + game.name;
  const firstImage = driveInfos(game.imageDriveUrl)[0];
  image.src = firstImage ? firstImage.preview : "";
  if (!firstImage) image.hidden = true;
  image.onerror = () => { image.hidden = true; };

  const icon = document.createElement("span");
  icon.className = "app-icon app-icon-fallback";
  const iconInfo = driveInfo(game.iconDriveUrl);
  if (iconInfo) {
    const iconImage = document.createElement("img");
    iconImage.src = iconInfo.preview;
    iconImage.alt = "Ikon " + game.name;
    iconImage.onerror = () => { iconImage.remove(); icon.textContent = (game.name || "A").slice(0, 1).toUpperCase(); };
    icon.append(iconImage);
  } else {
    icon.textContent = (game.name || "A").slice(0, 1).toUpperCase();
  }

  const tag = document.createElement("span");
  tag.className = "tag";
  tag.textContent = String(game.category || "LAINNYA").toUpperCase();

  art.append(image, icon, tag);

  const info = document.createElement("div");
  info.className = "tile-info";
  const copy = document.createElement("div");
  const name = document.createElement("strong");
  name.textContent = game.name || "Aplikasi tanpa nama";
  const subtitle = document.createElement("small");
  subtitle.textContent = String(game.description || "Informasi dan sumber file tersedia di halaman detail.").trim();
  copy.append(name, subtitle);
  const arrow = document.createElement("span");
  arrow.className = "open-arrow";
  arrow.textContent = "DETAIL ↗";
  info.append(copy, arrow);

  const meta = document.createElement("div");
  meta.className = "tile-meta";
  const versionBadge = document.createElement("span");
  versionBadge.className = "tile-version";
  versionBadge.textContent = game.currentVersion ? "VERSI " + game.currentVersion : "RILIS AWAL · VERSI BELUM DICANTUMKAN";
  const detailCta = document.createElement("span");
  detailCta.className = "tile-open";
  detailCta.textContent = "BUKA DETAIL ↗";
  meta.append(versionBadge, detailCta);

  card.append(art, info, meta);
  return card;
}

function renderCatalog() {
  const root = $("catalog");
  if (!root) return;
  root.replaceChildren();

  const search = ($("search")?.value || "").trim().toLowerCase();
  const shown = games.filter((game) =>
    (String(game.name || "") + " " + String(game.category || "")).toLowerCase().includes(search)
  );

  const count = $("count");
  if (count) count.textContent = shown.length + " ITEM" + (shown.length === 1 ? "" : "S") + " TERSEDIA";

  if (!shown.length) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "File tidak ditemukan. Coba kata kunci lain.";
    root.append(empty);
    return;
  }

  shown.forEach((game) => {
    const card = createCatalogCard(game);
    if (card) root.append(card);
  });
}


const catalogRoot = $("catalog");
if (catalogRoot) {
  const staticMinecraft = $("minecraftTile");
  if (staticMinecraft) {
    staticMinecraft.dataset.gameId = DEFAULT_GAME.id;
    staticMinecraft.dataset.localGame = "true";
  }
  catalogRoot.addEventListener("click", (event) => {
    if (event.target.closest("a,button,input,textarea,select")) return;
    const card = event.target.closest(".tile[data-game-id]");
    if (!card || !catalogRoot.contains(card)) return;
    const game = card.dataset.localGame === "true"
      ? DEFAULT_GAME
      : games.find((item) => item.id === card.dataset.gameId);
    if (game) openDetail(game);
  });
  catalogRoot.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const card = event.target.closest(".tile[data-game-id]");
    if (!card || !catalogRoot.contains(card)) return;
    event.preventDefault();
    const game = card.dataset.localGame === "true"
      ? DEFAULT_GAME
      : games.find((item) => item.id === card.dataset.gameId);
    if (game) openDetail(game);
  });
}

function closeDetail() {
  $("detail")?.classList.remove("active");
  $("detail")?.setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
  if (reviewUnsubscribe) {
    reviewUnsubscribe();
    reviewUnsubscribe = null;
  }
}

function refreshOwnerActions() {
  const actions = $("ownerActions");
  if (!actions) return;
  const isOwner = !!currentUser && !!activeGame && !activeGame.local && activeGame.ownerUid === currentUser.uid;
  actions.hidden = !isOwner;
}

function renderReleaseHistory(items) {
  const root = $("releaseHistory");
  if (!root) return;
  root.replaceChildren();

  if (!items.length) {
    const empty = document.createElement("p");
    empty.className = "release-empty";
    empty.textContent = "Riwayat versi belum tersedia untuk file ini.";
    root.append(empty);
    return;
  }

  items.forEach((release, index) => {
    const row = document.createElement("article");
    row.className = "release-row";

    const copy = document.createElement("div");
    const version = document.createElement("b");
    version.textContent = "VERSI " + (release.version || "Tidak diketahui") + (index === 0 ? " · TERBARU" : "");
    const notes = document.createElement("p");
    notes.textContent = release.notes || "Tidak ada catatan pembaruan.";
    copy.append(version, notes);

    const fileInfo = driveInfo(release.apkDriveUrl);
    if (fileInfo) {
      const actions = document.createElement("div");
      actions.className = "release-actions";

      const download = document.createElement("a");
      download.className = "release-download";
      download.href = driveDownloadUrl(fileInfo);
      download.target = "_blank";
      download.rel = "noopener noreferrer";
      download.textContent = "↓ UNDUH";

      const openDrive = document.createElement("a");
      openDrive.className = "release-drive";
      openDrive.href = fileInfo.url;
      openDrive.target = "_blank";
      openDrive.rel = "noopener noreferrer";
      openDrive.textContent = "BUKA DRIVE ↗";

      actions.append(download, openDrive);
      row.append(copy, actions);
    } else {
      row.append(copy);
    }
    root.append(row);
  });
}

async function loadReleaseHistory(game) {
  const info = $("releaseInfo");
  if (info) info.textContent = game.currentVersion ? "VERSI TERBARU: " + game.currentVersion : "VERSI: BELUM DITENTUKAN";

  const list = $("releaseHistory");
  if (!list) return;
  if (game.local) {
    renderReleaseHistory([]);
    return;
  }

  list.textContent = "Memuat riwayat versi…";
  try {
    const snapshot = await getDocs(query(
      collection(db, "game_catalog", game.id, "releases"),
      orderBy("createdAt", "desc")
    ));
    if (activeGame.id !== game.id) return;
    renderReleaseHistory(snapshot.docs.filter((item) => !item.metadata.hasPendingWrites).map((item) => item.data()));
  } catch (error) {
    console.warn("Riwayat versi belum dapat dimuat:", error);
    if (activeGame.id === game.id) {
      list.textContent = "Riwayat versi belum dapat dimuat. Versi terbaru tetap ditampilkan.";
    }
  }
}

function openDetail(game) {
  activeGame = game;
  const detail = $("detail");
  detail?.classList.add("active");
  detail?.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";

  $("detailKicker").textContent = String(game.category || "FILE").toUpperCase() + " / FILE DETAIL";
  $("detailName").textContent = game.name || "Tanpa nama";
  $("detailDescription").textContent = game.description || "Buka sumber file melalui Google Drive. File tidak dipasang otomatis.";
  $("releaseInfo").textContent = game.currentVersion
    ? "VERSI AKTIF · " + game.currentVersion
    : "RILIS AWAL · NOMOR VERSI BELUM DICANTUMKAN";
  const releaseIntro = $("releaseHistory");
  if (releaseIntro && game.latestNotes) releaseIntro.textContent = "CATATAN RILIS TERBARU · " + game.latestNotes;

  const mainFile = driveInfo(game.apkDriveUrl);
  $("detailIconLink").href = mainFile?.url || "#";

  const iconInfo = driveInfo(game.iconDriveUrl);
  $("detailIconImage").hidden = !iconInfo;
  $("detailIconFallback").hidden = !!iconInfo;
  if (iconInfo) {
    $("detailIconImage").src = iconInfo.preview;
    $("detailIconImage").onerror = () => {
      $("detailIconImage").hidden = true;
      $("detailIconFallback").hidden = false;
    };
  } else {
    $("detailIconFallback").textContent = (game.name || "A").slice(0, 1).toUpperCase();
  }

  const links = $("detailDriveLinks");
  links.replaceChildren();
  if (mainFile) {
    const download = document.createElement("a");
    download.className = "detail-drive-link primary download-primary";
    download.href = driveDownloadUrl(mainFile);
    download.target = "_blank";
    download.rel = "noopener noreferrer";
    download.textContent = "↓ UNDUH SEKARANG";

    const openDrive = document.createElement("a");
    openDrive.className = "detail-drive-link drive-secondary";
    openDrive.href = mainFile.url;
    openDrive.target = "_blank";
    openDrive.rel = "noopener noreferrer";
    openDrive.textContent = "BUKA DI DRIVE ↗";

    links.append(download, openDrive);
  }

  const images = driveInfos(game.imageDriveUrl);
  const previews = $("detailPreviews");
  previews.replaceChildren();
  if (images.length) {
    images.forEach((image, index) => {
      const preview = document.createElement("a");
      preview.className = "preview";
      preview.href = image.url;
      preview.target = "_blank";
      preview.rel = "noopener noreferrer";

      const img = document.createElement("img");
      img.loading = "lazy";
      img.src = image.preview;
      img.alt = "Preview " + game.name + " " + (index + 1);
      img.onerror = () => {
        img.onerror = null;
        img.src = "https://drive.google.com/uc?export=view&id=" + encodeURIComponent(image.id);
      };

      const label = document.createElement("span");
      label.textContent = "GAMBAR " + (index + 1) + " / BUKA DRIVE";
      preview.append(img, label);
      previews.append(preview);
    });
  } else {
    const placeholder = document.createElement("div");
    placeholder.className = "preview";
    const label = document.createElement("span");
    label.textContent = "GAME / APP PREVIEW";
    placeholder.append(label);
    previews.append(placeholder);
  }

  $("status").textContent = "File dibuka melalui Google Drive; tidak ada instalasi otomatis.";
  $("appReviews").hidden = false;
  refreshOwnerActions();
  loadReleaseHistory(game);
  startReviews(game);
}

function startCatalog() {
  const catalogQuery = query(collection(db, "game_catalog"), orderBy("createdAt", "desc"));
  catalogUnsubscribe = onSnapshot(catalogQuery, { includeMetadataChanges: true }, (snapshot) => {
    const saved = snapshot.docs
      .filter((item) => !item.metadata.hasPendingWrites)
      .map((item) => ({ id: item.id, ...item.data() }));
    games = [DEFAULT_GAME, ...saved];
    renderCatalog();
    refreshOwnerActions();
  }, (error) => {
    console.error("Catalog read error:", error);
    games = [DEFAULT_GAME];
    renderCatalog();
    const notice = document.createElement("div");
    notice.className = "empty";
    notice.textContent = error.code === "permission-denied"
      ? "Firebase menolak akses katalog. Periksa Firestore Rules."
      : "Katalog belum terhubung. File bawaan tetap ditampilkan.";
    $("catalog").append(notice);
  });
}

function setWizardStatus(message, isError = false) {
  const status = $("saveGameStatus");
  status.textContent = message;
  status.className = isError ? "save-status error" : "save-status";
}

function showWizard() {
  if (isPublishing) return;
  $("addGameModal").classList.add("active");
  $("addGameModal").setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
}

function hideWizard() {
  $("addGameModal").classList.remove("active");
  $("addGameModal").setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
}

function resetWizard() {
  $("addGameForm").reset();
  setWizardStatus("");
  $("wizardPreviewName").textContent = "Nama aplikasi";
  $("wizardPreviewCategory").textContent = "KATEGORI";
  $("wizardPreviewVersion").textContent = "Versi belum dipilih";
  $("wizardPreviewFile").textContent = "Link file belum diisi";
  $("wizardPreviewNotes").textContent = "Belum ada catatan pembaruan.";
}

function updateWizardStep() {
  const step = wizardSteps[wizardStepIndex];
  document.querySelectorAll(".wizard-panel").forEach((panel) => {
    panel.hidden = Number(panel.dataset.panel) !== step;
  });
  document.querySelectorAll(".wizard-step-indicator").forEach((indicator) => {
    const value = Number(indicator.dataset.step);
    indicator.classList.toggle("active", value === step);
    indicator.classList.toggle("complete", wizardSteps.indexOf(value) >= 0 && wizardSteps.indexOf(value) < wizardStepIndex);
  });
  $("wizardPrev").hidden = wizardStepIndex === 0;
  $("wizardNext").hidden = wizardStepIndex === wizardSteps.length - 1;
  $("wizardPublish").hidden = wizardStepIndex !== wizardSteps.length - 1;
  $("wizardPublish").disabled = false;
  updateWizardPreview();
}

function openWizard(mode = "create", game = null) {
  if (isPublishing) return;
  wizardMode = mode;
  wizardGame = game;
  if (mode === "create") {
    resetWizard();
    wizardSteps = [1, 2, 3];
    wizardStepIndex = 0;
    $("wizardTitle").textContent = "Buat aplikasi atau file";
    $("wizardIntro").textContent = "Isi informasi, tambahkan versi dan link, lalu tinjau sebelum diterbitkan.";
    $("wizardPanel1Title").textContent = "Informasi aplikasi";
    $("wizardPanel2Title").textContent = "Versi dan file awal";
    $("wizardPublish").textContent = "TERBITKAN KE PUBLIK";
  } else if (mode === "edit") {
    resetWizard();
    wizardSteps = [1, 3];
    wizardStepIndex = 0;
    $("wizardTitle").textContent = "Edit informasi aplikasi";
    $("wizardIntro").textContent = "Perbarui nama, kategori, deskripsi, ikon, atau gambar tanpa mengubah riwayat rilis.";
    $("wizardPanel1Title").textContent = "Edit informasi aplikasi";
    $("wizardPublish").textContent = "SIMPAN PERUBAHAN";
    $("wizardName").value = game.name || "";
    $("wizardCategory").value = game.category || "Game Android";
    $("wizardDescription").value = game.description || "";
    $("wizardIconUrl").value = game.iconDriveUrl || "";
    $("wizardImages").value = game.imageDriveUrl || "";
  } else {
    resetWizard();
    wizardSteps = [2, 3];
    wizardStepIndex = 0;
    $("wizardTitle").textContent = "Tambah versi baru";
    $("wizardIntro").textContent = "Versi baru akan disimpan sebagai rilis tersendiri; versi sebelumnya tetap ada.";
    $("wizardPanel2Title").textContent = "Rilis baru";
    $("wizardPublish").textContent = "TERBITKAN VERSI";
    $("wizardVersion").value = "";
    $("wizardFileUrl").value = "";
    $("wizardReleaseNotes").value = "";
  }
  setWizardStatus("");
  updateWizardStep();
  showWizard();
  if (mode === "create" || mode === "edit") $("wizardName").focus();
  else $("wizardVersion").focus();
}

function validateWizardStep(step) {
  const name = $("wizardName").value.trim();
  const icon = $("wizardIconUrl").value.trim();
  const imageText = $("wizardImages").value.trim();

  if (step === 1 && wizardMode !== "release") {
    if (name.length < 2 || name.length > 60) {
      setWizardStatus("Nama aplikasi harus berisi 2 sampai 60 karakter.", true);
      $("wizardName").focus();
      return false;
    }
    if (icon && !driveInfo(icon)) {
      setWizardStatus("Link ikon harus berupa link Google Drive yang valid.", true);
      $("wizardIconUrl").focus();
      return false;
    }
    if (imageText && !driveInfos(imageText).length) {
      setWizardStatus("Masukkan setidaknya satu link gambar Google Drive yang valid.", true);
      $("wizardImages").focus();
      return false;
    }
    if (imageText && driveInfos(imageText).length !== imageText.split(/[\n,]+/).filter((item) => item.trim()).length) {
      setWizardStatus("Ada link gambar yang formatnya tidak dikenali.", true);
      $("wizardImages").focus();
      return false;
    }
  }

  if (step === 2 && wizardMode !== "edit") {
    const version = $("wizardVersion").value.trim();
    const file = $("wizardFileUrl").value.trim();
    if (!version || version.length > 40) {
      setWizardStatus("Nomor versi wajib diisi (maksimal 40 karakter).", true);
      $("wizardVersion").focus();
      return false;
    }
    if (!driveInfo(file)) {
      setWizardStatus("Link file utama wajib berupa link Google Drive yang valid.", true);
      $("wizardFileUrl").focus();
      return false;
    }
    if (wizardMode === "release" && version === String(wizardGame?.currentVersion || "")) {
      setWizardStatus("Nomor versi baru sama dengan versi yang sedang aktif.", true);
      $("wizardVersion").focus();
      return false;
    }
  }
  return true;
}

function updateWizardPreview() {
  $("wizardPreviewName").textContent = $("wizardName").value.trim() || (wizardGame?.name || "Nama aplikasi");
  $("wizardPreviewCategory").textContent = ($("wizardCategory").value || wizardGame?.category || "KATEGORI").toUpperCase();
  $("wizardPreviewVersion").textContent = wizardMode === "edit"
    ? "Versi tidak diubah"
    : "VERSI " + ($("wizardVersion").value.trim() || "BELUM DIISI");
  const file = driveInfo($("wizardFileUrl").value);
  $("wizardPreviewFile").textContent = file ? "Link Google Drive dikenali" : "Link file belum diisi";
  $("wizardPreviewNotes").textContent = $("wizardReleaseNotes").value.trim() || "Belum ada catatan pembaruan.";
}

function wizardData() {
  const images = driveInfos($("wizardImages").value).map((item) => item.url);
  const icon = driveInfo($("wizardIconUrl").value);
  const file = driveInfo($("wizardFileUrl").value);
  return {
    name: $("wizardName").value.trim(),
    category: $("wizardCategory").value,
    description: $("wizardDescription").value.trim(),
    iconDriveUrl: icon ? icon.url : "",
    imageDriveUrl: images.join("\n"),
    version: $("wizardVersion").value.trim(),
    apkDriveUrl: file ? file.url : "",
    notes: $("wizardReleaseNotes").value.trim()
  };
}

function updatePublishingButtons(disabled) {
  $("openAddGame").disabled = disabled;
  $("editGameButton").disabled = disabled;
  $("newReleaseButton").disabled = disabled;
  $("deleteGameButton").disabled = disabled;
}

async function publishWizard() {
  if (isPublishing) return;
  for (const step of wizardSteps) {
    if (!validateWizardStep(step)) {
      const index = wizardSteps.indexOf(step);
      wizardStepIndex = index;
      updateWizardStep();
      return;
    }
  }

  const payload = wizardData();
  const taskId = "catalog-publish";
  isPublishing = true;
  updatePublishingButtons(true);
  $("wizardPublish").disabled = true;
  setTask(taskId, "Aplikasi atau file Anda sedang diproses. Menunggu konfirmasi server…", "pending");
  hideWizard();

  try {
    const user = currentUser || await authPromise;
    if (!user) {
      throw new Error("Kontribusi belum aktif. Aktifkan Firebase Authentication → Anonymous.");
    }

    if (wizardMode === "create") {
      const appRef = doc(collection(db, "game_catalog"));
      const releaseRef = doc(collection(db, "game_catalog", appRef.id, "releases"));
      const batch = writeBatch(db);

      batch.set(appRef, {
        name: payload.name,
        category: payload.category,
        description: payload.description,
        apkDriveUrl: payload.apkDriveUrl,
        iconDriveUrl: payload.iconDriveUrl,
        imageDriveUrl: payload.imageDriveUrl,
        currentVersion: payload.version,
        currentReleaseId: releaseRef.id,
        latestNotes: payload.notes,
        ownerUid: user.uid,
        schemaVersion: 2,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      batch.set(releaseRef, {
        version: payload.version,
        apkDriveUrl: payload.apkDriveUrl,
        notes: payload.notes,
        ownerUid: user.uid,
        status: "public",
        createdAt: serverTimestamp()
      });

      await batch.commit();
    } else if (wizardMode === "edit") {
      if (!wizardGame || wizardGame.ownerUid !== user.uid) {
        throw new Error("Aplikasi ini bukan milik identitas pengunjung saat ini.");
      }
      await updateDoc(doc(db, "game_catalog", wizardGame.id), {
        name: payload.name,
        category: payload.category,
        description: payload.description,
        iconDriveUrl: payload.iconDriveUrl,
        imageDriveUrl: payload.imageDriveUrl,
        updatedAt: serverTimestamp()
      });
    } else {
      if (!wizardGame || wizardGame.ownerUid !== user.uid) {
        throw new Error("Aplikasi ini bukan milik identitas pengunjung saat ini.");
      }
      const appRef = doc(db, "game_catalog", wizardGame.id);
      const releaseRef = doc(collection(db, "game_catalog", wizardGame.id, "releases"));
      const batch = writeBatch(db);

      batch.update(appRef, {
        apkDriveUrl: payload.apkDriveUrl,
        currentVersion: payload.version,
        currentReleaseId: releaseRef.id,
        latestNotes: payload.notes,
        updatedAt: serverTimestamp()
      });

      batch.set(releaseRef, {
        version: payload.version,
        apkDriveUrl: payload.apkDriveUrl,
        notes: payload.notes,
        ownerUid: user.uid,
        status: "public",
        createdAt: serverTimestamp()
      });

      await batch.commit();
    }

    clearTask(taskId);
    setTask(taskId, wizardMode === "edit"
      ? "Perubahan aplikasi berhasil disimpan dan dikonfirmasi server."
      : "Berhasil diterbitkan ke publik. Data sudah dikonfirmasi server.", "success", "dismiss", "TUTUP");
    resetWizard();
    hideWizard();
    showToast("Data berhasil dikirim ke katalog.");
  } catch (error) {
    console.error("Catalog publish error:", error);
    const message = error?.message || "Terjadi kesalahan saat menerbitkan data.";
    setWizardStatus(message + " Isi formulir tetap disimpan agar bisa dicoba lagi.", true);
    clearTask(taskId);
    setTask(taskId, "Publikasi belum berhasil: " + message, "error", "retry-wizard", "BUKA FORMULIR");
    showToast("Publikasi belum berhasil. Data formulir tidak dihapus.", true);
    showWizard();
  } finally {
    isPublishing = false;
    updatePublishingButtons(false);
    $("wizardPublish").disabled = false;
  }
}

function reviewCollectionFor(game) {
  return game.local
    ? collection(db, "minecraft_patch_reviews")
    : collection(db, "game_catalog", game.id, "reviews");
}

function renderReviews(snapshot) {
  const root = $("reviewItems");
  root.replaceChildren();
  const items = snapshot.docs
    .filter((item) => !item.metadata.hasPendingWrites)
    .map((item) => ({ id: item.id, ...item.data() }));

  if (!items.length) {
    const empty = document.createElement("p");
    empty.className = "review-muted";
    empty.textContent = "Belum ada ulasan. Jadilah yang pertama!";
    root.append(empty);
    $("reviewAverage").textContent = "—";
    $("reviewAverageStars").textContent = "☆☆☆☆☆";
    $("reviewTotal").textContent = "0 ulasan";
    return;
  }

  items.forEach((item) => {
    const entry = document.createElement("article");
    entry.className = "review-entry";

    const heading = document.createElement("div");
    heading.className = "review-entry-head";
    const name = document.createElement("b");
    name.textContent = item.name || "Pengunjung";
    const stars = document.createElement("div");
    stars.className = "review-stars";
    const rating = Math.max(0, Math.min(5, Number(item.rating) || 0));
    stars.textContent = "★".repeat(rating) + "☆".repeat(5 - rating);
    heading.append(name, stars);

    const text = document.createElement("p");
    text.textContent = item.text || "";
    entry.append(heading, text);

    if (currentUser && item.ownerUid === currentUser.uid) {
      const actions = document.createElement("div");
      actions.className = "review-owner-actions";

      const edit = document.createElement("button");
      edit.type = "button";
      edit.textContent = "EDIT";
      edit.addEventListener("click", async () => {
        const next = window.prompt("Ubah komentar:", item.text || "");
        if (next === null) return;
        if (next.trim().length < 3 || next.trim().length > 500) {
          showToast("Komentar harus berisi 3–500 karakter.", true);
          return;
        }
        edit.disabled = true;
        try {
          await updateDoc(doc(reviewCollectionFor(activeGame), item.id), {
            text: next.trim(),
            updatedAt: serverTimestamp()
          });
          showToast("Komentar berhasil diperbarui.");
        } catch (error) {
          showToast("Komentar gagal diperbarui. Periksa Firestore Rules.", true);
        } finally {
          edit.disabled = false;
        }
      });

      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "HAPUS";
      remove.addEventListener("click", async () => {
        if (!window.confirm("Hapus ulasan ini?")) return;
        remove.disabled = true;
        try {
          await deleteDoc(doc(reviewCollectionFor(activeGame), item.id));
          showToast("Komentar berhasil dihapus.");
        } catch (error) {
          showToast("Komentar gagal dihapus. Periksa Firestore Rules.", true);
          remove.disabled = false;
        }
      });

      actions.append(edit, remove);
      entry.append(actions);
    }
    root.append(entry);
  });

  const average = items.reduce((total, item) => total + (Number(item.rating) || 0), 0) / items.length;
  $("reviewAverage").textContent = average.toFixed(1);
  $("reviewAverageStars").textContent = "★".repeat(Math.round(average)) + "☆".repeat(5 - Math.round(average));
  $("reviewTotal").textContent = items.length + " ulasan";
}

function startReviews(game) {
  if (reviewUnsubscribe) {
    reviewUnsubscribe();
    reviewUnsubscribe = null;
  }

  const list = $("reviewItems");
  list.textContent = "Menghubungkan database…";
  try {
    const reviewQuery = query(reviewCollectionFor(game), orderBy("createdAt", "desc"));
    reviewUnsubscribe = onSnapshot(reviewQuery, { includeMetadataChanges: true }, renderReviews, (error) => {
      console.warn("Reviews read error:", error);
      $("reviewTotal").textContent = error.code === "permission-denied"
        ? "Aturan Firestore menolak akses ulasan"
        : "Ulasan belum dapat dimuat";
    });
  } catch (error) {
    console.error(error);
    $("reviewTotal").textContent = "Ulasan belum dapat dimuat";
  }
}

const starButtons = [...document.querySelectorAll("#reviewStarPick button")];
starButtons.forEach((button) => {
  button.addEventListener("click", () => {
    chosenRating = Number(button.dataset.star);
    starButtons.forEach((star) => {
      star.classList.toggle("active", Number(star.dataset.star) <= chosenRating);
    });
  });
});

$("appReviewForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = $("appReviewName").value.trim();
  const text = $("appReviewText").value.trim();

  if (!chosenRating) {
    $("appReviewStatus").textContent = "Pilih rating bintang dulu.";
    return;
  }
  if (name.length < 2 || name.length > 32 || text.length < 3 || text.length > 500) {
    $("appReviewStatus").textContent = "Nama harus 2–32 karakter dan komentar 3–500 karakter.";
    return;
  }

  const button = $("appReviewSend");
  const taskId = "review-" + Date.now();
  button.disabled = true;
  button.textContent = "SEDANG DIPROSES…";
  $("appReviewStatus").textContent = "Ulasan Anda sedang diproses. Menunggu konfirmasi server…";
  setTask(taskId, "Komentar dan rating Anda sedang diproses. Menunggu konfirmasi server…", "pending");

  try {
    const user = currentUser || await authPromise;
    if (!user) throw new Error("Kontribusi belum aktif. Aktifkan Firebase Authentication → Anonymous.");

    const data = {
      name,
      text,
      rating: chosenRating,
      ownerUid: user.uid,
      createdAt: serverTimestamp()
    };
    if (!activeGame.local) data.appId = activeGame.id;

    await addDoc(reviewCollectionFor(activeGame), data);

    clearTask(taskId);
    setTask(taskId, "Komentar dan rating berhasil dikirim ke publik.", "success", "dismiss", "TUTUP");
    $("appReviewForm").reset();
    chosenRating = 0;
    starButtons.forEach((star) => star.classList.remove("active"));
    $("appReviewStatus").textContent = "Ulasan berhasil dikirim dan dikonfirmasi server.";
  } catch (error) {
    console.error("Review send error:", error);
    const message = error?.message || "Periksa koneksi dan Firestore Rules.";
    clearTask(taskId);
    setTask(taskId, "Komentar belum terkirim: " + message, "error", "dismiss", "TUTUP");
    $("appReviewStatus").textContent = "Gagal mengirim. Teks dan rating tetap ada agar bisa dicoba lagi.";
  } finally {
    button.disabled = false;
    button.textContent = "KIRIM ULASAN ↗";
  }
});

async function deleteOwnedGame() {
  if (!activeGame || activeGame.local || !currentUser || activeGame.ownerUid !== currentUser.uid) return;
  if (!window.confirm("Hapus aplikasi ini beserta riwayat versi dan ulasannya?")) return;

  const taskId = "delete-" + activeGame.id;
  setTask(taskId, "Aplikasi, riwayat versi, dan ulasan sedang diproses untuk dihapus…", "pending");
  $("deleteGameButton").disabled = true;

  try {
    const appRef = doc(db, "game_catalog", activeGame.id);
    const releases = await getDocs(collection(db, "game_catalog", activeGame.id, "releases"));
    const reviews = await getDocs(collection(db, "game_catalog", activeGame.id, "reviews"));
    const docs = [...releases.docs, ...reviews.docs];
    if (docs.length > 450) throw new Error("Terlalu banyak riwayat untuk dihapus dalam satu proses. Hubungi pengelola.");

    const batch = writeBatch(db);
    docs.forEach((item) => batch.delete(item.ref));
    batch.delete(appRef);
    await batch.commit();

    clearTask(taskId);
    setTask(taskId, "Aplikasi dan data turunannya berhasil dihapus.", "success", "dismiss", "TUTUP");
    closeDetail();
  } catch (error) {
    console.error(error);
    clearTask(taskId);
    setTask(taskId, "Penghapusan gagal: " + (error.message || "Periksa Firestore Rules."), "error", "dismiss", "TUTUP");
  } finally {
    $("deleteGameButton").disabled = false;
  }
}

const defaultSettings = { language: "id", theme: "dark", reducedMotion: false, targetLanguage: "id" };
let settings = { ...defaultSettings };
try {
  const stored = JSON.parse(localStorage.getItem("driver-download-settings") || "{}");
  settings = { ...defaultSettings, ...stored };
} catch {
  settings = { ...defaultSettings };
}

const languages = {
  id: {
    search: "Cari file…",
    add: "＋ TAMBAH APLIKASI / FILE",
    settings: "PENGATURAN",
    collection: "KOLEKSI GAME & APLIKASI",
    back: "← Kembali",
    review: "ULASAN & RATING"
  },
  en: {
    search: "Search files…",
    add: "＋ ADD APP / FILE",
    settings: "SETTINGS",
    collection: "GAMES & APPS COLLECTION",
    back: "← Back",
    review: "REVIEWS & RATINGS"
  }
};

function saveSettings() {
  try {
    localStorage.setItem("driver-download-settings", JSON.stringify(settings));
  } catch (error) {
    console.warn("Pengaturan tidak dapat disimpan di perangkat ini.", error);
  }
}

function applySettings() {
  document.documentElement.dataset.theme = settings.theme;
  document.documentElement.dataset.motion = settings.reducedMotion ? "reduced" : "normal";
  document.documentElement.lang = settings.language === "en" ? "en" : "id";

  const text = languages[settings.language] || languages.id;
  $("search").placeholder = text.search;
  $("openAddGame").textContent = text.add;
  $("openSettings").textContent = text.settings;
  document.querySelector(".section-head h2").textContent = text.collection;
  $("back").textContent = text.back;
  document.querySelector(".review-title").textContent = text.review;

  $("settingLanguage").value = settings.language;
  $("settingTheme").value = settings.theme;
  $("settingMotion").checked = settings.reducedMotion;
  $("settingTargetLanguage").value = settings.targetLanguage;
  saveSettings();
}

function openSettings() {
  $("settingsModal").classList.add("active");
  $("settingsModal").setAttribute("aria-hidden", "false");
}
function closeSettings() {
  $("settingsModal").classList.remove("active");
  $("settingsModal").setAttribute("aria-hidden", "true");
}

$("settingLanguage").addEventListener("change", (event) => {
  settings.language = event.target.value;
  applySettings();
});
$("settingTheme").addEventListener("change", (event) => {
  settings.theme = event.target.value;
  applySettings();
});
$("settingMotion").addEventListener("change", (event) => {
  settings.reducedMotion = event.target.checked;
  applySettings();
});
$("settingTargetLanguage").addEventListener("change", (event) => {
  settings.targetLanguage = event.target.value;
  saveSettings();
});

$("translateDescription").addEventListener("click", () => {
  const target = settings.targetLanguage || "id";
  const text = $("detailDescription").textContent || "";
  const url = "https://translate.google.com/?sl=auto&tl=" + encodeURIComponent(target)
    + "&text=" + encodeURIComponent(text) + "&op=translate";
  window.open(url, "_blank", "noopener,noreferrer");
});

$("openAddGame").addEventListener("click", () => openWizard("create"));
$("openSettings").addEventListener("click", openSettings);
$("closeSettings").addEventListener("click", closeSettings);
$("settingsModal").addEventListener("click", (event) => {
  if (event.target === $("settingsModal")) closeSettings();
});
$("closeAddGame").addEventListener("click", hideWizard);
$("wizardCancel").addEventListener("click", hideWizard);
$("addGameModal").addEventListener("click", (event) => {
  if (event.target === $("addGameModal") && !isPublishing) hideWizard();
});
$("wizardPrev").addEventListener("click", () => {
  if (wizardStepIndex > 0) {
    wizardStepIndex -= 1;
    updateWizardStep();
  }
});
$("wizardNext").addEventListener("click", () => {
  const step = wizardSteps[wizardStepIndex];
  if (!validateWizardStep(step)) return;
  if (wizardStepIndex < wizardSteps.length - 1) {
    wizardStepIndex += 1;
    updateWizardStep();
  }
});
$("wizardPublish").addEventListener("click", publishWizard);

["wizardName", "wizardCategory", "wizardDescription", "wizardIconUrl", "wizardImages",
 "wizardVersion", "wizardFileUrl", "wizardReleaseNotes"].forEach((id) => {
  $(id).addEventListener("input", updateWizardPreview);
  $(id).addEventListener("change", updateWizardPreview);
});

$("editGameButton").addEventListener("click", () => openWizard("edit", activeGame));
$("newReleaseButton").addEventListener("click", () => openWizard("release", activeGame));
$("deleteGameButton").addEventListener("click", deleteOwnedGame);
$("back").addEventListener("click", closeDetail);
$("search").addEventListener("input", renderCatalog);
$("skipSplash").addEventListener("click", () => $("splashScreen").classList.add("done"));
window.setTimeout(() => $("splashScreen").classList.add("done"), 2100);

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if ($("settingsModal").classList.contains("active")) closeSettings();
    else if ($("addGameModal").classList.contains("active") && !isPublishing) hideWizard();
    else closeDetail();
  }
});

applySettings();
updateAuthStatus();
startCatalog();
