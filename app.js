// Apuntes a Audio — Motor 100% en navegador (GitHub Pages compatible, coste 0 EUR)

const MAX_CHUNK_LEN = 220; // Evita el corte de ~15 s en Chromium con SpeechSynthesis
const WORDS_PER_MINUTE = 155;
const PDFJS_WORKER_URL = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.8.69/pdf.worker.min.mjs";

const state = {
  notes: [],        // { id, title, sourceType, rawText }
  paragraphs: [],   // { noteId, text, isHeading }
  currentIndex: 0,
  isPlaying: false,
  isPaused: false,
  runToken: 0,
  voices: [],
  mediaRecorder: null,
  recordStream: null,
  recordedChunks: [],
  isRecording: false,
};

// Elementos del DOM
const el = {
  themeToggle: document.getElementById("themeToggle"),
  themeIcon: document.getElementById("themeIcon"),
  dropZone: document.getElementById("dropZone"),
  pickFilesBtn: document.getElementById("pickFilesBtn"),
  fileInput: document.getElementById("fileInput"),
  clearAllBtn: document.getElementById("clearAllBtn"),
  manualTitle: document.getElementById("manualTitle"),
  manualText: document.getElementById("manualText"),
  addManualBtn: document.getElementById("addManualBtn"),
  noteCount: document.getElementById("noteCount"),
  wordCount: document.getElementById("wordCount"),
  estDuration: document.getElementById("estDuration"),
  noteList: document.getElementById("noteList"),
  cleanMarkdown: document.getElementById("cleanMarkdown"),
  readTitles: document.getElementById("readTitles"),
  statusBadge: document.getElementById("statusBadge"),
  voiceSelect: document.getElementById("voiceSelect"),
  rateRange: document.getElementById("rateRange"),
  rateValue: document.getElementById("rateValue"),
  pitchRange: document.getElementById("pitchRange"),
  pitchValue: document.getElementById("pitchValue"),
  prevBtn: document.getElementById("prevBtn"),
  playPauseBtn: document.getElementById("playPauseBtn"),
  stopBtn: document.getElementById("stopBtn"),
  nextBtn: document.getElementById("nextBtn"),
  progressBar: document.getElementById("progressBar"),
  progressFill: document.getElementById("progressFill"),
  progressLabel: document.getElementById("progressLabel"),
  progressPercent: document.getElementById("progressPercent"),
  recordBtn: document.getElementById("recordBtn"),
  alertBox: document.getElementById("alertBox"),
  transcriptView: document.getElementById("transcriptView"),
};

// --- Utilidades de UI ---

function showAlert(message, type = "info") {
  el.alertBox.textContent = message;
  el.alertBox.className = `alert ${type}`;
  el.alertBox.classList.remove("hidden");
}

function clearAlert() {
  el.alertBox.classList.add("hidden");
  el.alertBox.textContent = "";
}

function setStatus(label, variant = "") {
  el.statusBadge.textContent = label;
  el.statusBadge.className = variant ? `badge ${variant}` : "badge";
}

function countWords(text) {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).length;
}

function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// --- Tema claro/oscuro ---

function initTheme() {
  const saved = localStorage.getItem("apuntes-theme");
  const theme = saved === "light" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", theme);
  el.themeIcon.textContent = theme === "dark" ? "☀️" : "🌙";
}

el.themeToggle.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme");
  const next = current === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem("apuntes-theme", next);
  el.themeIcon.textContent = next === "dark" ? "☀️" : "🌙";
});

// --- Limpieza y segmentación de texto ---

function stripMarkdown(md) {
  return md
    // Bloques de código
    .replace(/```[\s\S]*?```/g, " (bloque de código omitido) ")
    // Código en línea
    .replace(/`([^`]+)`/g, "$1")
    // Imágenes ![alt](url) -> alt
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    // Enlaces [texto](url) -> texto
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    // Encabezados
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    // Citas
    .replace(/^\s*>\s?/gm, "")
    // Listas con viñetas
    .replace(/^\s*[-*+]\s+/gm, "")
    // Separadores horizontales
    .replace(/^\s*([-*_]){3,}\s*$/gm, "")
    // Negrita / cursiva / tachado
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(\*|_)(.*?)\1/g, "$2")
    .replace(/~~(.*?)~~/g, "$1")
    // Tablas markdown simples
    .replace(/\|/g, ", ");
}

function splitIntoParagraphs(text) {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split(/\n{2,}|\n(?=\s*(?:[-*•]|\d+[.)])\s)/)
    .map((block) => block.replace(/\s*\n\s*/g, " ").replace(/\s{2,}/g, " ").trim())
    .filter(Boolean);
}

/**
 * Divide un párrafo largo en fragmentos <= MAX_CHUNK_LEN respetando frases/palabras
 * para evitar que Chrome corte la síntesis tras ~15 segundos.
 */
function chunkText(text, maxLen = MAX_CHUNK_LEN) {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const sentences = clean.match(/[^.!?…;:]+[.!?…;:]*/g) || [clean];
  const chunks = [];
  let buffer = "";

  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;

    if ((buffer ? buffer + " " : "").length + sentence.length <= maxLen) {
      buffer = buffer ? `${buffer} ${sentence}` : sentence;
    } else {
      if (buffer) {
        chunks.push(buffer);
        buffer = "";
      }
      if (sentence.length <= maxLen) {
        buffer = sentence;
      } else {
        // Último recurso: dividir por palabras
        const words = sentence.split(/\s+/);
        let wordBuf = "";
        for (const w of words) {
          if ((wordBuf ? wordBuf + " " : "").length + w.length <= maxLen) {
            wordBuf = wordBuf ? `${wordBuf} ${w}` : w;
          } else {
            if (wordBuf) chunks.push(wordBuf);
            wordBuf = w;
          }
        }
        if (wordBuf) buffer = wordBuf;
      }
    }
  }
  if (buffer) chunks.push(buffer);
  return chunks;
}

// --- Extracción de texto por formato ---

async function extractTextFromFile(file) {
  const lower = file.name.toLowerCase();

  if (lower.endsWith(".txt") || lower.endsWith(".md") || lower.endsWith(".markdown")) {
    const text = await file.text();
    const type = lower.endsWith(".txt") ? "TXT" : "MD";
    return { text, type };
  }

  if (lower.endsWith(".pdf")) {
    const pdfjsLib = await import("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.8.69/pdf.min.mjs");
    pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
    const arrayBuffer = await file.arrayBuffer();
    const doc = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const pageText = content.items.map((item) => item.str || "").join(" ");
      if (pageText.trim()) pages.push(pageText.trim());
    }
    return { text: pages.join("\n\n"), type: "PDF" };
  }

  if (lower.endsWith(".docx")) {
    if (!window.mammoth) {
      throw new Error("La librería para leer .docx aún no ha terminado de cargar. Inténtalo en un segundo.");
    }
    const arrayBuffer = await file.arrayBuffer();
    const result = await window.mammoth.extractRawText({ arrayBuffer });
    return { text: result.value || "", type: "DOCX" };
  }

  throw new Error(`Formato no compatible: ${file.name}. Usa .txt, .md, .pdf o .docx.`);
}

async function handleFiles(fileList) {
  if (!fileList || fileList.length === 0) return;
  clearAlert();
  setStatus("Procesando...");

  const errors = [];
  let added = 0;

  for (const file of Array.from(fileList)) {
    try {
      const { text, type } = await extractTextFromFile(file);
      if (!text.trim()) {
        errors.push(`"${file.name}" no contiene texto legible (si es un PDF escaneado necesitaría OCR).`);
        continue;
      }
      const title = file.name.replace(/\.[^.]+$/, "");
      state.notes.push({
        id: makeId(),
        title,
        sourceType: type,
        rawText: text,
      });
      added++;
    } catch (err) {
      errors.push(`${file.name}: ${err.message || err}`);
    }
  }

  el.fileInput.value = "";
  rebuildAndRender();

  if (errors.length > 0) {
    showAlert(errors.join(" | "), "error");
    setStatus("Con avisos", "error");
  } else if (added > 0) {
    showAlert(`Se añadieron ${added} apunte${added === 1 ? "" : "s"} correctamente.`, "success");
    setStatus("Listo");
  } else {
    setStatus("Listo");
  }
}

// --- Gestión de estado y renderizado ---

function rebuildParagraphs() {
  const cleanMd = el.cleanMarkdown.checked;
  const includeTitles = el.readTitles.checked;
  const result = [];

  for (const note of state.notes) {
    if (includeTitles) {
      result.push({
        noteId: note.id,
        text: note.title,
        isHeading: true,
      });
    }
    const processed = cleanMd ? stripMarkdown(note.rawText) : note.rawText;
    for (const p of splitIntoParagraphs(processed)) {
      result.push({
        noteId: note.id,
        text: p,
        isHeading: false,
      });
    }
  }

  state.paragraphs = result;
  if (state.currentIndex >= state.paragraphs.length) {
    state.currentIndex = 0;
  }
}

function renderNotes() {
  el.noteList.innerHTML = "";
  if (state.notes.length === 0) {
    const li = document.createElement("li");
    li.className = "empty-state";
    li.textContent = "Todavía no has cargado ningún apunte. Sube archivos o pega texto arriba.";
    el.noteList.appendChild(li);
    return;
  }

  state.notes.forEach((note, idx) => {
    const words = countWords(note.rawText);
    const li = document.createElement("li");
    li.className = "note-item";

    const meta = document.createElement("div");
    meta.className = "note-meta";
    const title = document.createElement("div");
    title.className = "note-title";
    title.textContent = note.title;
    const sub = document.createElement("div");
    sub.className = "note-sub";
    sub.textContent = `${note.sourceType} · ${words} palabras`;
    meta.append(title, sub);

    const actions = document.createElement("div");
    actions.className = "note-actions";

    const upBtn = document.createElement("button");
    upBtn.className = "icon-btn";
    upBtn.type = "button";
    upBtn.title = "Subir";
    upBtn.setAttribute("aria-label", `Subir ${note.title}`);
    upBtn.textContent = "↑";
    upBtn.disabled = idx === 0;
    upBtn.addEventListener("click", () => moveNote(idx, -1));

    const downBtn = document.createElement("button");
    downBtn.className = "icon-btn";
    downBtn.type = "button";
    downBtn.title = "Bajar";
    downBtn.setAttribute("aria-label", `Bajar ${note.title}`);
    downBtn.textContent = "↓";
    downBtn.disabled = idx === state.notes.length - 1;
    downBtn.addEventListener("click", () => moveNote(idx, 1));

    const delBtn = document.createElement("button");
    delBtn.className = "icon-btn del";
    delBtn.type = "button";
    delBtn.title = "Eliminar";
    delBtn.setAttribute("aria-label", `Eliminar ${note.title}`);
    delBtn.textContent = "✕";
    delBtn.addEventListener("click", () => removeNote(idx));

    actions.append(upBtn, downBtn, delBtn);
    li.append(meta, actions);
    el.noteList.appendChild(li);
  });
}

function renderTranscript() {
  el.transcriptView.innerHTML = "";
  if (state.paragraphs.length === 0) {
    const p = document.createElement("p");
    p.className = "empty-state";
    p.textContent = "Aquí aparecerán los párrafos de tus apuntes listos para leer y escuchar.";
    el.transcriptView.appendChild(p);
    return;
  }

  state.paragraphs.forEach((item, idx) => {
    const p = document.createElement("p");
    p.className = "paragraph-item";
    if (item.isHeading) p.classList.add("is-heading");
    if (idx === state.currentIndex && (state.isPlaying || state.isPaused)) {
      p.classList.add("active");
    }
    p.dataset.index = String(idx);
    p.textContent = item.text;
    p.addEventListener("click", () => jumpToParagraph(idx));
    el.transcriptView.appendChild(p);
  });
}

function updateStatsAndControls() {
  const totalWords = state.notes.reduce((acc, n) => acc + countWords(n.rawText), 0);
  const rate = parseFloat(el.rateRange.value) || 1.0;
  const minutes = totalWords > 0 ? Math.max(1, Math.round(totalWords / (WORDS_PER_MINUTE * rate))) : 0;

  el.noteCount.textContent = String(state.notes.length);
  el.wordCount.textContent = String(totalWords);
  el.estDuration.textContent = `${minutes} min`;

  const hasContent = state.paragraphs.length > 0;
  el.clearAllBtn.disabled = state.notes.length === 0;
  el.playPauseBtn.disabled = !hasContent;
  el.stopBtn.disabled = !hasContent || (!state.isPlaying && !state.isPaused);
  el.prevBtn.disabled = !hasContent || state.currentIndex <= 0;
  el.nextBtn.disabled = !hasContent || state.currentIndex >= state.paragraphs.length - 1;
  el.recordBtn.disabled = !hasContent && !state.isRecording;

  updateProgressUI();
}

function updateProgressUI() {
  const total = state.paragraphs.length;
  const currentDisplay = total === 0 ? 0 : Math.min(state.currentIndex + 1, total);
  const pct = total === 0 ? 0 : Math.round((currentDisplay / total) * 100);

  el.progressLabel.textContent = `Párrafo ${currentDisplay} / ${total}`;
  el.progressPercent.textContent = `${pct}%`;
  el.progressFill.style.width = `${pct}%`;
  el.progressBar.setAttribute("aria-valuenow", String(pct));
}

function highlightActiveParagraph() {
  const nodes = el.transcriptView.querySelectorAll(".paragraph-item");
  nodes.forEach((node) => {
    const idx = Number(node.dataset.index);
    const active = idx === state.currentIndex;
    node.classList.toggle("active", active);
    if (active) {
      node.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  });
}

function rebuildAndRender() {
  stopPlayback();
  rebuildParagraphs();
  renderNotes();
  renderTranscript();
  updateStatsAndControls();
}

function moveNote(index, delta) {
  const target = index + delta;
  if (target < 0 || target >= state.notes.length) return;
  const [moved] = state.notes.splice(index, 1);
  state.notes.splice(target, 0, moved);
  rebuildAndRender();
}

function removeNote(index) {
  state.notes.splice(index, 1);
  rebuildAndRender();
}

// --- Voces TTS (SpeechSynthesis) ---

function loadVoices() {
  if (!("speechSynthesis" in window)) {
    el.voiceSelect.innerHTML = `<option value="">Tu navegador no soporta síntesis de voz</option>`;
    showAlert("Este navegador no soporta SpeechSynthesis. Usa Chrome, Edge, Firefox o Safari actualizado.", "error");
    return;
  }

  const all = window.speechSynthesis.getVoices();
  if (all.length === 0) return;

  // Priorizar voces en español y ordenar alfabéticamente
  const sorted = [...all].sort((a, b) => {
    const aEs = a.lang.toLowerCase().startsWith("es") ? 0 : 1;
    const bEs = b.lang.toLowerCase().startsWith("es") ? 0 : 1;
    if (aEs !== bEs) return aEs - bEs;
    return a.name.localeCompare(b.name, "es");
  });

  state.voices = sorted;
  const prevValue = el.voiceSelect.value;
  el.voiceSelect.innerHTML = "";

  sorted.forEach((voice) => {
    const opt = document.createElement("option");
    opt.value = voice.voiceURI;
    opt.textContent = `${voice.name} (${voice.lang})${voice.default ? " · predeterminada" : ""}`;
    el.voiceSelect.appendChild(opt);
  });

  if (prevValue && sorted.some((v) => v.voiceURI === prevValue)) {
    el.voiceSelect.value = prevValue;
  } else {
    const firstEs = sorted.find((v) => v.lang.toLowerCase().startsWith("es"));
    if (firstEs) el.voiceSelect.value = firstEs.voiceURI;
  }
}

function getSelectedVoice() {
  const uri = el.voiceSelect.value;
  return state.voices.find((v) => v.voiceURI === uri) || null;
}

// --- Reproducción ---

function stopPlayback() {
  state.runToken++;
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  state.isPlaying = false;
  state.isPaused = false;
  el.playPauseBtn.textContent = "▶ Reproducir";
  setStatus("Listo");
  updateStatsAndControls();
}

function pausePlayback() {
  if (!state.isPlaying || !("speechSynthesis" in window)) return;
  window.speechSynthesis.pause();
  state.isPlaying = false;
  state.isPaused = true;
  el.playPauseBtn.textContent = "▶ Reanudar";
  setStatus("En pausa", "paused");
}

function resumePlayback() {
  if (!state.isPaused || !("speechSynthesis" in window)) return;
  window.speechSynthesis.resume();
  state.isPlaying = true;
  state.isPaused = false;
  el.playPauseBtn.textContent = "⏸ Pausar";
  setStatus("Reproduciendo", "playing");
}

async function speakChunks(chunks, token) {
  const voice = getSelectedVoice();
  const rate = parseFloat(el.rateRange.value) || 1.0;
  const pitch = parseFloat(el.pitchRange.value) || 1.0;

  for (const chunk of chunks) {
    if (token !== state.runToken) return false;
    await new Promise((resolve) => {
      const utter = new SpeechSynthesisUtterance(chunk);
      if (voice) {
        utter.voice = voice;
        utter.lang = voice.lang;
      } else {
        utter.lang = "es-ES";
      }
      utter.rate = rate;
      utter.pitch = pitch;

      utter.onend = () => resolve();
      utter.onerror = (ev) => {
        if (ev.error !== "interrupted" && ev.error !== "canceled") {
          showAlert(`Error de síntesis de voz: ${ev.error}`, "error");
        }
        resolve();
      };

      window.speechSynthesis.speak(utter);
    });
  }
  return token === state.runToken;
}

async function startFromCurrent() {
  if (state.paragraphs.length === 0) return;
  if (!("speechSynthesis" in window)) {
    showAlert("Tu navegador no soporta SpeechSynthesis.", "error");
    return;
  }

  state.runToken++;
  const token = state.runToken;
  window.speechSynthesis.cancel();

  state.isPlaying = true;
  state.isPaused = false;
  el.playPauseBtn.textContent = "⏸ Pausar";
  setStatus("Reproduciendo", "playing");
  updateStatsAndControls();

  while (state.currentIndex < state.paragraphs.length && token === state.runToken) {
    highlightActiveParagraph();
    updateStatsAndControls();
    const paragraph = state.paragraphs[state.currentIndex];
    const chunks = chunkText(paragraph.text);
    const completed = await speakChunks(chunks, token);
    if (!completed) return;

    if (state.currentIndex < state.paragraphs.length - 1) {
      state.currentIndex++;
    } else {
      break;
    }
  }

  if (token === state.runToken) {
    state.isPlaying = false;
    state.isPaused = false;
    el.playPauseBtn.textContent = "▶ Reproducir";
    setStatus("Finalizado");
    updateStatsAndControls();
    if (state.isRecording) {
      stopRecording();
    }
  }
}

function jumpToParagraph(index) {
  if (index < 0 || index >= state.paragraphs.length) return;
  state.currentIndex = index;
  highlightActiveParagraph();
  updateStatsAndControls();
  startFromCurrent();
}

// --- Grabación opcional del audio de la pestaña (descarga .webm sin backend) ---

function pickSupportedAudioMime() {
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"];
  for (const mime of candidates) {
    if (window.MediaRecorder && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return "";
}

async function toggleRecording() {
  if (state.isRecording) {
    stopRecording();
    return;
  }

  if (!navigator.mediaDevices?.getDisplayMedia || !window.MediaRecorder) {
    showAlert("Tu navegador no permite grabar audio de la pestaña. Usa Chrome o Edge en ordenador.", "error");
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: true,
    });

    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) {
      stream.getTracks().forEach((t) => t.stop());
      showAlert("No se detectó audio. Al compartir, marca la casilla «Compartir audio de la pestaña».", "error");
      return;
    }

    const audioOnlyStream = new MediaStream(audioTracks);
    const mimeType = pickSupportedAudioMime();
    const recorder = new MediaRecorder(audioOnlyStream, mimeType ? { mimeType } : undefined);

    state.recordedChunks = [];
    state.recordStream = stream;
    state.mediaRecorder = recorder;
    state.isRecording = true;

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) state.recordedChunks.push(ev.data);
    };

    recorder.onstop = () => {
      const type = mimeType || "audio/webm";
      const blob = new Blob(state.recordedChunks, { type });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `apuntes-audio-${new Date().toISOString().slice(0, 10)}.webm`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);

      if (state.recordStream) {
        state.recordStream.getTracks().forEach((t) => t.stop());
        state.recordStream = null;
      }
      state.isRecording = false;
      el.recordBtn.textContent = "⏺ Grabar audio de la pestaña";
      el.recordBtn.classList.remove("btn-recording");
      updateStatsAndControls();
      showAlert("Audio descargado en tu equipo (.webm).", "success");
    };

    // Si el usuario pulsa "Dejar de compartir" en el navegador
    stream.getVideoTracks()[0]?.addEventListener("ended", () => {
      if (state.isRecording) stopRecording();
    });

    recorder.start();
    el.recordBtn.textContent = "⏹ Detener y descargar";
    el.recordBtn.classList.add("btn-recording");
    showAlert("Grabando audio de la pestaña. Iniciando lectura...", "info");

    if (!state.isPlaying) {
      startFromCurrent();
    }
  } catch (err) {
    if (err?.name !== "NotAllowedError") {
      showAlert(`No se pudo iniciar la grabación: ${err.message || err}`, "error");
    }
  }
}

function stopRecording() {
  if (state.mediaRecorder && state.mediaRecorder.state !== "inactive") {
    state.mediaRecorder.stop();
  }
}

// --- Eventos ---

el.pickFilesBtn.addEventListener("click", (ev) => {
  ev.stopPropagation();
  el.fileInput.click();
});

el.dropZone.addEventListener("click", () => el.fileInput.click());
el.dropZone.addEventListener("keydown", (ev) => {
  if (ev.key === "Enter" || ev.key === " ") {
    ev.preventDefault();
    el.fileInput.click();
  }
});

el.dropZone.addEventListener("dragover", (ev) => {
  ev.preventDefault();
  el.dropZone.classList.add("dragover");
});

el.dropZone.addEventListener("dragleave", () => {
  el.dropZone.classList.remove("dragover");
});

el.dropZone.addEventListener("drop", (ev) => {
  ev.preventDefault();
  el.dropZone.classList.remove("dragover");
  handleFiles(ev.dataTransfer?.files);
});

el.fileInput.addEventListener("change", () => handleFiles(el.fileInput.files));

el.addManualBtn.addEventListener("click", () => {
  const raw = el.manualText.value.trim();
  if (!raw) {
    showAlert("Escribe o pega algún texto antes de añadir el apunte.", "error");
    return;
  }
  const title = el.manualTitle.value.trim() || `Apunte ${state.notes.length + 1}`;
  state.notes.push({
    id: makeId(),
    title,
    sourceType: "TEXTO",
    rawText: raw,
  });
  el.manualTitle.value = "";
  el.manualText.value = "";
  clearAlert();
  rebuildAndRender();
});

el.clearAllBtn.addEventListener("click", () => {
  state.notes = [];
  state.currentIndex = 0;
  clearAlert();
  rebuildAndRender();
});

el.cleanMarkdown.addEventListener("change", rebuildAndRender);
el.readTitles.addEventListener("change", rebuildAndRender);

el.rateRange.addEventListener("input", () => {
  el.rateValue.textContent = `${Number(el.rateRange.value).toFixed(1)}x`;
  updateStatsAndControls();
});

el.pitchRange.addEventListener("input", () => {
  el.pitchValue.textContent = Number(el.pitchRange.value).toFixed(2);
});

el.playPauseBtn.addEventListener("click", () => {
  if (state.isPlaying) {
    pausePlayback();
  } else if (state.isPaused) {
    resumePlayback();
  } else {
    startFromCurrent();
  }
});

el.stopBtn.addEventListener("click", stopPlayback);

el.prevBtn.addEventListener("click", () => {
  if (state.currentIndex > 0) jumpToParagraph(state.currentIndex - 1);
});

el.nextBtn.addEventListener("click", () => {
  if (state.currentIndex < state.paragraphs.length - 1) jumpToParagraph(state.currentIndex + 1);
});

el.recordBtn.addEventListener("click", toggleRecording);

// Inicialización
initTheme();
loadVoices();
if ("speechSynthesis" in window && "onvoiceschanged" in window.speechSynthesis) {
  window.speechSynthesis.onvoiceschanged = loadVoices;
}
updateStatsAndControls();
