import { useCallback, useEffect, useRef, useState } from "react";
import type {
  CSSProperties,
  Dispatch,
  PointerEvent,
  ReactNode,
  SetStateAction,
} from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Check,
  ChevronRight,
  CircleHelp,
  Download,
  Expand,
  Eye,
  EyeOff,
  FileImage,
  Grid2X2,
  History,
  ImagePlus,
  Info,
  LoaderCircle,
  LockKeyhole,
  Minus,
  Move,
  Plus,
  RotateCcw,
  ScanFace,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  X,
} from "lucide-react";
import {
  BACKGROUNDS,
  DEFAULT_TRANSFORM,
  KEEP_ORIGINAL_BG_ID,
  PHOTO_HEIGHT,
  PHOTO_WIDTH,
  QUALITY_RULE,
  assessPhotoQuality,
  blobDataUrl,
  clamp,
  compressJpeg,
  downloadFile,
  drawPhoto,
  loadImage,
  removeBackground,
  sampleCutout,
  sourceCanvas,
} from "./utils/photo";
import type { PhotoQuality, PhotoSource, PhotoTransform } from "./utils/photo";
import { SAMPLE_PORTRAIT } from "./assets/portrait-data";

type TransformSetter = Dispatch<SetStateAction<PhotoTransform>>;
type ExportRecord = {
  id: string;
  name: string;
  dataUrl: string;
  size: number;
  background: string;
  date: string;
};
type DialogType = "guide" | "preview" | "export" | null;
type Notice = { text: string; error?: boolean };
const HISTORY_KEY = "fangcun-photo-history-v1";

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`brand ${compact ? "brand-compact" : ""}`}>
      <div className="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 32 32" fill="none">
          <path
            d="M11 6H7a1 1 0 0 0-1 1v4M21 6h4a1 1 0 0 1 1 1v4M26 21v4a1 1 0 0 1-1 1h-4M11 26H7a1 1 0 0 1-1-1v-4"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <circle
            cx="16"
            cy="13"
            r="3.4"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <path
            d="M10.5 22c.7-3 2.5-4.5 5.5-4.5s4.8 1.5 5.5 4.5"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      </div>
      <div className="brand-copy">
        <span>
          方寸<span className="brand-period">.</span>
        </span>
        <small>PHOTO STUDIO</small>
      </div>
    </div>
  );
}

function PhotoCanvas({
  source,
  background,
  transform,
  setTransform,
  grid,
  empty = false,
  className = "",
}: {
  source: PhotoSource | null;
  background: string;
  transform: PhotoTransform;
  setTransform: TransformSetter;
  grid: boolean;
  empty?: boolean;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(
    null,
  );
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (canvasRef.current && source)
      drawPhoto(canvasRef.current, source, background, transform);
  }, [source, background, transform]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      setTransform((current) => ({
        ...current,
        zoom: clamp(current.zoom - event.deltaY * 0.001, 0.7, 2.2),
      }));
    };
    frame.addEventListener("wheel", handleWheel, { passive: false });
    return () => frame.removeEventListener("wheel", handleWheel);
  }, [setTransform]);

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      ox: transform.x,
      oy: transform.y,
    };
    setDragging(true);
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    const ratio =
      PHOTO_WIDTH / event.currentTarget.getBoundingClientRect().width;
    const start = drag.current;
    setTransform((current) => ({
      ...current,
      x: clamp(
        start.ox + (event.clientX - start.x) * ratio,
        -PHOTO_WIDTH,
        PHOTO_WIDTH,
      ),
      y: clamp(
        start.oy + (event.clientY - start.y) * ratio,
        -PHOTO_HEIGHT,
        PHOTO_HEIGHT,
      ),
    }));
  }

  return (
    <div
      ref={frameRef}
      className={`photo-frame ${dragging ? "is-dragging" : ""} ${className}`}
      style={{ backgroundColor: background }}
      tabIndex={0}
      role="application"
      aria-label="照片构图区域，可拖动照片、滚轮缩放，或使用方向键微调"
      onPointerDown={pointerDown}
      onPointerMove={pointerMove}
      onPointerUp={() => {
        drag.current = null;
        setDragging(false);
      }}
      onPointerCancel={() => {
        drag.current = null;
        setDragging(false);
      }}
      onLostPointerCapture={() => {
        drag.current = null;
        setDragging(false);
      }}
      onKeyDown={(event) => {
        const amount = event.shiftKey ? 10 : 1;
        const direction = (
          {
            ArrowLeft: [-amount, 0],
            ArrowRight: [amount, 0],
            ArrowUp: [0, -amount],
            ArrowDown: [0, amount],
          } as Record<string, number[]>
        )[event.key];
        if (direction) {
          event.preventDefault();
          setTransform((current) => ({
            ...current,
            x: clamp(current.x + direction[0], -480, 480),
            y: clamp(current.y + direction[1], -640, 640),
          }));
        }
      }}
    >
      <canvas
        ref={canvasRef}
        width={PHOTO_WIDTH}
        height={PHOTO_HEIGHT}
        aria-label="480 × 640 像素证件照"
      />
      {!source && (
        <span className={`photo-loading ${empty ? "is-empty" : ""}`}>
          {empty ? (
            <>
              <FileImage size={26} strokeWidth={1.4} />
              <small>暂无照片，请先上传</small>
            </>
          ) : (
            <LoaderCircle className="spin" size={24} />
          )}
        </span>
      )}
      <motion.svg
        className="photo-grid"
        viewBox="0 0 480 640"
        fill="none"
        animate={{ opacity: grid ? 1 : 0 }}
        transition={{ duration: 0.18 }}
        aria-hidden="true"
        data-testid="photo-grid"
        data-visible={grid}
      >
        <path d="M80 0V640M160 0V640M240 0V640M320 0V640M400 0V640M0 80H480M0 160H480M0 240H480M0 320H480M0 400H480M0 480H480M0 560H480" />
        <rect x="0.75" y="0.75" width="478.5" height="638.5" />
      </motion.svg>
      <i className="crop-corner corner-tl" />
      <i className="crop-corner corner-tr" />
      <i className="crop-corner corner-bl" />
      <i className="crop-corner corner-br" />
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      className={`toggle ${checked ? "is-on" : ""}`}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
    >
      <span />
    </button>
  );
}

function ZoomControl({
  transform,
  setTransform,
  id,
}: {
  transform: PhotoTransform;
  setTransform: TransformSetter;
  id: string;
}) {
  const percentage = Math.round(transform.zoom * 100);
  const updateZoom = (amount: number) =>
    setTransform((current) => ({
      ...current,
      zoom: clamp(current.zoom + amount, 0.7, 2.2),
    }));
  return (
    <div className="zoom-control">
      <div className="control-label">
        <label htmlFor={id}>照片缩放</label>
        <output htmlFor={id}>
          {percentage}
          <span>%</span>
        </output>
      </div>
      <div className="range-row">
        <button
          className="zoom-step"
          onClick={() => updateZoom(-0.05)}
          aria-label="缩小照片"
          disabled={percentage <= 70}
        >
          <Minus size={15} />
        </button>
        <input
          id={id}
          aria-label="照片缩放比例"
          type="range"
          min="70"
          max="220"
          value={percentage}
          style={
            {
              "--range-progress": `${((percentage - 70) / 150) * 100}%`,
            } as CSSProperties
          }
          onChange={(event) =>
            setTransform((current) => ({
              ...current,
              zoom: Number(event.target.value) / 100,
            }))
          }
        />
        <button
          className="zoom-step"
          onClick={() => updateZoom(0.05)}
          aria-label="放大照片"
          disabled={percentage >= 220}
        >
          <Plus size={15} />
        </button>
      </div>
    </div>
  );
}

function PositionControl({ setTransform }: { setTransform: TransformSetter }) {
  return (
    <div className="position-control">
      <span>位置微调</span>
      <div className="nudge-buttons">
        {[
          { icon: ArrowLeft, x: -4, y: 0, text: "向左移动" },
          { icon: ArrowUp, x: 0, y: -4, text: "向上移动" },
          { icon: ArrowDown, x: 0, y: 4, text: "向下移动" },
          { icon: ArrowRight, x: 4, y: 0, text: "向右移动" },
        ].map(({ icon: Icon, x, y, text }) => (
          <button
            key={text}
            aria-label={text}
            title={text}
            onClick={() =>
              setTransform((current) => ({
                ...current,
                x: clamp(current.x + x, -480, 480),
                y: clamp(current.y + y, -640, 640),
              }))
            }
          >
            <Icon size={14} />
          </button>
        ))}
      </div>
    </div>
  );
}

function Modal({
  title,
  subtitle,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
      dialog?.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`app-dialog ${wide ? "dialog-wide" : ""}`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      aria-label={title}
    >
      <motion.div
        className="dialog-inner"
        initial={{ opacity: 0, y: 12, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.22 }}
      >
        <header className="dialog-header">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button
            className="icon-button"
            onClick={onClose}
            aria-label="关闭弹窗"
          >
            <X size={20} />
          </button>
        </header>
        {children}
      </motion.div>
    </dialog>
  );
}

function readHistory(): ExportRecord[] {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(HISTORY_KEY) || "[]",
    );
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (record) =>
          typeof record?.id === "string" &&
          typeof record?.dataUrl === "string" &&
          record.dataUrl.startsWith("data:image/jpeg;"),
      )
      .slice(0, 20);
  } catch {
    return [];
  }
}

function QualityReport({ quality }: { quality: PhotoQuality | null }) {
  const verdict = !quality
    ? "检测中…"
    : quality.level === "high"
      ? quality.resolutionOk
        ? "清晰 · 可放心导出"
        : "清晰 · 但分辨率不足"
      : quality.level === "medium"
        ? "一般 · 建议换更清晰原图"
        : "模糊 · 建议更换照片";
  return (
    <section
      className={`quality-report quality-${quality?.level ?? "pending"}`}
      data-testid="quality-report"
      aria-label="照片质量检测"
    >
      <div className="quality-head">
        <span className="quality-title">
          <ScanFace size={14} />
          照片质量检测
        </span>
        <span className="quality-verdict">{verdict}</span>
      </div>
      <div className="quality-metrics">
        <div className="quality-metric">
          <span>原图分辨率</span>
          <strong>
            {quality ? `${quality.width} × ${quality.height}` : "—"}
          </strong>
        </div>
        <div className="quality-metric">
          <span>清晰度得分</span>
          <strong>
            {quality ? quality.score : "—"} <small>/ 100</small>
          </strong>
        </div>
        <div className="quality-metric">
          <span>导出规格</span>
          <strong>480 × 640</strong>
        </div>
      </div>
      <p className="quality-method">
        <Info size={12} />
        {QUALITY_RULE}
      </p>
      {quality && quality.tips.length > 0 && (
        <div className="quality-tips">
          <h4>如何解决</h4>
          <ul>
            {quality.tips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function AppContent() {
  const [view, setView] = useState<"editor" | "history">("editor");
  const [dialog, setDialog] = useState<DialogType>(null);
  const [original, setOriginal] = useState<PhotoSource | null>(null);
  const [cutout, setCutout] = useState<PhotoSource | null>(null);
  const [fileName, setFileName] = useState("示例人像.jpg");
  const [isSample, setIsSample] = useState(true);
  const [background, setBackground] = useState<(typeof BACKGROUNDS)[number]>(
    BACKGROUNDS[0],
  );
  const [transform, setTransform] = useState<PhotoTransform>({
    ...DEFAULT_TRANSFORM,
  });
  const [grid, setGrid] = useState(true);
  const [showOriginal, setShowOriginal] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [history, setHistory] = useState<ExportRecord[]>(readHistory);
  const [exportBlob, setExportBlob] = useState<Blob | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [exported, setExported] = useState(false);
  const [saving, setSaving] = useState(false);
  const [quality, setQuality] = useState<PhotoQuality | null>(null);
  const [hasCutout, setHasCutout] = useState(true);
  const [sampleFailed, setSampleFailed] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const uploadId = useRef(0);
  const savedBlob = useRef<Blob | null>(null);
  const notify = useCallback(
    (text: string, error = false) => setNotice({ text, error }),
    [],
  );
  const reset = () => setTransform({ ...DEFAULT_TRANSFORM });
  const keepOriginalBackground = background.id === KEEP_ORIGINAL_BG_ID;
  const displaySource =
    keepOriginalBackground || showOriginal ? original : cutout;
  const exportSource = keepOriginalBackground ? original : cutout;

  useEffect(() => {
    let active = true;
    loadImage(SAMPLE_PORTRAIT)
      .catch(() => loadImage("./images/portrait.jpg"))
      .then((image) => {
        if (!active) return;
        setOriginal(image);
        setCutout(sampleCutout(image));
        setHasCutout(true);
        setQuality(assessPhotoQuality(image));
      })
      .catch(() => {
        if (!active) return;
        setSampleFailed(true);
        notify("示例图片未能加载，请上传你的照片。", true);
      });
    return () => {
      active = false;
    };
  }, [notify]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch {
      /* Downloads still work if browser storage is full or disabled. */
    }
  }, [history]);

  useEffect(() => {
    if (dialog !== "export" || !exportSource) return;
    let active = true;
    setCompressing(true);
    setExportBlob(null);
    setExported(false);
    const timer = window.setTimeout(async () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = PHOTO_WIDTH;
        canvas.height = PHOTO_HEIGHT;
        drawPhoto(canvas, exportSource, background.color, transform);
        const blob = await compressJpeg(canvas);
        if (active) setExportBlob(blob);
      } catch {
        if (active) notify("照片压缩失败，请关闭预览后重试。", true);
      } finally {
        if (active) setCompressing(false);
      }
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [dialog, exportSource, background.color, transform, notify]);

  async function uploadPhoto(file: File | undefined) {
    if (!file || processing) return;
    if (file.size > 25 * 1024 * 1024) {
      notify("照片不能超过 25MB，请选择较小的图片。", true);
      return;
    }
    const requestId = ++uploadId.current;
    setProcessing(true);
    const objectUrl = URL.createObjectURL(file);
    try {
      let image: HTMLImageElement;
      try {
        image = await loadImage(objectUrl);
      } catch {
        notify(
          "浏览器无法解码这张图片：iPhone 的 HEIC 等格式需先转换，请改用 JPG / PNG / WebP。",
          true,
        );
        return;
      }

      const assessed = assessPhotoQuality(image);
      if (requestId !== uploadId.current) return;
      setQuality(assessed);
      setFileName(file.name);
      setIsSample(false);

      const source = sourceCanvas(image);
      let processed: PhotoSource = source;
      let cutoutReason: string | null = null;
      try {
        processed = await removeBackground(source);
      } catch (error) {
        cutoutReason = error instanceof Error ? error.message : "抠图计算失败";
      }
      if (requestId !== uploadId.current) return;

      // Import always succeeds: the photo lands in the editor even when the
      // cutout step cannot run, so background switching simply stays off.
      setOriginal(source);
      setCutout(processed);
      setHasCutout(cutoutReason === null);
      setShowOriginal(false);
      setTransform({ ...DEFAULT_TRANSFORM });

      if (cutoutReason) {
        notify(
          `照片已导入；未能自动换底（${cutoutReason}），将按原图背景导出。`,
        );
      } else if (assessed.level === "low") {
        notify(
          `清晰度得分 ${assessed.score} / 100，照片偏模糊，换底边缘可能不干净，建议查看下方检测结果。`,
        );
      } else if (!assessed.resolutionOk) {
        notify(
          `原图 ${assessed.width} × ${assessed.height} 低于 480 × 640，导出会被放大，建议换用原图。`,
        );
      } else {
        notify(
          `照片已就位，清晰度得分 ${assessed.score} / 100${assessed.level === "medium" ? "（一般）" : ""}。`,
        );
      }
    } catch (error) {
      console.warn("import failed:", error);
      notify("照片导入失败：文件可能已损坏，请换一张图片重试。", true);
    } finally {
      URL.revokeObjectURL(objectUrl);
      if (requestId === uploadId.current) setProcessing(false);
    }
  }

  function openExport() {
    setGrid(true);
    setDialog("export");
  }

  async function savePhoto() {
    if (!exportBlob || compressing || saving) return;
    setSaving(true);
    try {
      const dataUrl = await blobDataUrl(exportBlob);
      const name = `fangcun_480x640_${background.id}.jpg`;
      // Persist the record before the download starts so it is never lost.
      if (savedBlob.current !== exportBlob) {
        const record: ExportRecord = {
          id: String(Date.now()),
          name,
          dataUrl,
          size: exportBlob.size,
          background: background.name,
          date: new Date().toISOString(),
        };
        const next = [record, ...history].slice(0, 20);
        setHistory(next);
        try {
          localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
        } catch {
          /* Keep the download working even if storage is full. */
        }
        savedBlob.current = exportBlob;
      }
      downloadFile(dataUrl, name);
      setExported(true);
      notify(
        `证件照已导出，480 × 640 px · ${(exportBlob.size / 1024).toFixed(1)} KB`,
      );
    } catch {
      notify("导出失败，请重试。", true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button
          className="brand-button"
          aria-label="方寸首页"
          onClick={() => setView("editor")}
        >
          <Brand />
        </button>
        <div className="nav-section-label">创作空间</div>
        <nav className="main-nav" aria-label="主导航">
          <button
            className={`nav-link ${view === "editor" ? "active" : ""}`}
            aria-label="证件照制作"
            onClick={() => setView("editor")}
          >
            <ScanFace size={19} />
            <span>证件照制作</span>
            {view === "editor" && <span className="nav-active-dot" />}
          </button>
          <button
            className={`nav-link ${view === "history" ? "active" : ""}`}
            aria-label="导出记录"
            onClick={() => setView("history")}
          >
            <History size={19} />
            <span>导出记录</span>
            {history.length > 0 && (
              <span className="nav-count">{history.length}</span>
            )}
          </button>
          <button
            className="nav-link"
            aria-label="制作指南"
            onClick={() => setDialog("guide")}
          >
            <BookOpen size={19} />
            <span>制作指南</span>
          </button>
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy-mark">
            <ShieldCheck size={22} strokeWidth={1.6} />
          </div>
          <h3>你的照片，只属于你</h3>
          <p>
            所有处理均在本地完成
            <br />
            我们不会上传或存储你的照片
          </p>
          <div className="sidebar-copyright">
            <span>方寸 PHOTO STUDIO</span>
            <span>&copy; 2026</span>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="mobile-brand">
            <button aria-label="方寸首页" onClick={() => setView("editor")}>
              <Brand compact />
            </button>
          </div>
          <div className="breadcrumb">
            <span>工作空间</span>
            <ChevronRight size={13} />
            <strong>{view === "editor" ? "证件照制作" : "导出记录"}</strong>
          </div>
          <div className="topbar-actions">
            <span className="local-status">
              <span />
              本地安全处理
            </span>
            <i />
            <button
              className="mobile-history-link icon-button"
              aria-label="查看导出记录"
              onClick={() => setView(view === "history" ? "editor" : "history")}
            >
              {view === "history" ? (
                <ScanFace size={17} />
              ) : (
                <History size={17} />
              )}
            </button>
            <button
              className="help-link"
              aria-label="使用指南"
              onClick={() => setDialog("guide")}
            >
              <CircleHelp size={16} />
              <span>使用指南</span>
            </button>
          </div>
        </header>
        <main className="main-content">
          <motion.header
            className="page-heading"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
          >
            <div>
              <div className="page-eyebrow">
                A LITTLE PHOTO. A BIG FIRST IMPRESSION.
              </div>
              <h1>
                {view === "editor" ? (
                  <>
                    小小方寸，刚好是你<span className="heading-dot">。</span>
                  </>
                ) : (
                  <>
                    每一张，都认真留存<span className="heading-dot">。</span>
                  </>
                )}
              </h1>
              <p>
                {view === "editor"
                  ? "上传、调整、导出，轻松制作一张合规的证件照。"
                  : "你的导出记录仅保存在当前浏览器，随时可以再次下载。"}
              </p>
            </div>
            {view === "editor" && (
              <div className="workflow" aria-label="制作步骤">
                <div className="workflow-step completed">
                  <span>
                    <Check size={12} />
                  </span>
                  <small>上传照片</small>
                </div>
                <i />
                <div className="workflow-step current">
                  <span>2</span>
                  <small>调整画面</small>
                </div>
                <i />
                <div className="workflow-step">
                  <span>3</span>
                  <small>导出照片</small>
                </div>
              </div>
            )}
          </motion.header>
          {view === "editor" ? (
            <motion.div
              className="workspace"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.08 }}
            >
              <div className="preview-column">
                <section className="preview-panel" aria-label="证件照预览">
                  <div className="preview-header">
                    <div className="panel-title">
                      <span className="panel-title-dot" />
                      <h2>照片预览</h2>
                      <span className="preview-subtitle">实时编辑</span>
                    </div>
                    <button
                      className={`compare-button ${showOriginal ? "selected" : ""}`}
                      aria-pressed={showOriginal}
                      onClick={() => setShowOriginal(!showOriginal)}
                    >
                      {showOriginal ? <EyeOff size={15} /> : <Eye size={15} />}
                      <span>{showOriginal ? "返回编辑" : "原图对比"}</span>
                    </button>
                  </div>
                  <div className="photo-stage">
                    <span className="sample-label">
                      {isSample
                        ? "示例照片 · 可直接体验"
                        : "你的照片 · 本地编辑"}
                    </span>
                    <button
                      className="expand-button icon-button"
                      title="放大预览"
                      aria-label="放大预览"
                      onClick={() => setDialog("preview")}
                    >
                      <Expand size={17} />
                    </button>
                    <div className="photo-composition">
                      <div className="dimension dimension-width">
                        <i />
                        <span>480 px</span>
                        <i />
                      </div>
                      <div className="dimension dimension-height">
                        <i />
                        <span>640 px</span>
                        <i />
                      </div>
                      <PhotoCanvas
                        empty={sampleFailed}
                        source={displaySource}
                        background={background.color}
                        transform={transform}
                        setTransform={setTransform}
                        grid={grid}
                      />
                    </div>
                    <div className="drag-hint">
                      <Move size={13} />
                      <span>拖动照片调整位置，滚轮缩放画面</span>
                    </div>
                  </div>
                  <div className="preview-toolbar">
                    <div className="grid-control">
                      <Grid2X2 size={16} />
                      <span>辅助网格</span>
                      <Toggle
                        checked={grid}
                        onChange={() => setGrid(!grid)}
                        label="显示红色辅助网格"
                      />
                      <small>8 行 × 6 列</small>
                    </div>
                    <div className="canvas-actions">
                      <button
                        onClick={() =>
                          setTransform((current) => ({
                            ...current,
                            x: 0,
                            y: 0,
                          }))
                        }
                        title="照片居中"
                        aria-label="照片居中"
                      >
                        <Target size={16} />
                        <span>居中</span>
                      </button>
                      <i />
                      <button
                        onClick={reset}
                        title="重置画面"
                        aria-label="重置画面"
                      >
                        <RotateCcw size={15} />
                        <span>重置</span>
                      </button>
                    </div>
                  </div>
                </section>
                <div className="preview-footnote">
                  <Info size={14} />
                  <p>
                    每格对应 <strong>80 × 80 px</strong>
                    ，红色网格仅用于辅助构图，不会出现在导出的照片中。
                  </p>
                </div>
                <QualityReport quality={quality} />
                <div className="quiet-signature">
                  <span />
                  把重要的第一印象，留给最自然的你。
                  <span />
                </div>
              </div>
              <section className="settings-panel" aria-label="照片设置">
                <input
                  ref={fileInput}
                  className="sr-only"
                  type="file"
                  accept="image/*"
                  aria-label="上传照片文件"
                  onChange={(event) => {
                    void uploadPhoto(event.target.files?.[0]);
                    event.target.value = "";
                  }}
                />
                <button
                  className={`upload-zone ${dragOver ? "is-dragover" : ""} ${processing ? "is-processing" : ""}`}
                  onClick={() => fileInput.current?.click()}
                  disabled={processing}
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDragOver(false);
                    void uploadPhoto(event.dataTransfer.files[0]);
                  }}
                >
                  <span className="upload-icon">
                    {processing ? (
                      <LoaderCircle className="spin" size={23} />
                    ) : (
                      <ImagePlus size={23} strokeWidth={1.6} />
                    )}
                  </span>
                  <span className="upload-copy">
                    <strong>
                      {processing ? "正在智能处理照片…" : "上传你的照片"}
                    </strong>
                    <small>
                      {processing
                        ? "人像抠图中，请稍候"
                        : "点击上传，或拖拽照片到这里"}
                    </small>
                  </span>
                  {!processing && <Plus className="upload-plus" size={15} />}
                </button>
                <p className="upload-types">支持 JPG / PNG / WebP，最大 25MB</p>
                <div className="settings-section background-section">
                  <div className="section-heading">
                    <h2>背景颜色</h2>
                    <span className="smart-label">
                      <Sparkles size={12} />
                      智能换底
                    </span>
                  </div>
                  <div className="background-options">
                    {BACKGROUNDS.map((option) => (
                      <button
                        key={option.id}
                        className={`background-option ${background.id === option.id ? "selected" : ""}`}
                        aria-pressed={background.id === option.id}
                        aria-label={
                          option.id === KEEP_ORIGINAL_BG_ID
                            ? "使用照片自带背景"
                            : `使用${option.name}背景`
                        }
                        onClick={() => setBackground(option)}
                      >
                        <span
                          className={`color-swatch${option.id === KEEP_ORIGINAL_BG_ID ? " is-original" : ""}`}
                          style={{ backgroundColor: option.color }}
                        >
                          {background.id === option.id && (
                            <motion.span
                              className="color-check"
                              initial={{ scale: 0.5 }}
                              animate={{ scale: 1 }}
                              transition={{
                                type: "spring",
                                stiffness: 450,
                                damping: 22,
                              }}
                            >
                              <Check size={10} strokeWidth={3} />
                            </motion.span>
                          )}
                        </span>
                        <span>{option.name}</span>
                      </button>
                    ))}
                  </div>
                  {keepOriginalBackground && (
                    <p className="background-fallback-note">
                      <Info size={11} />
                      不做抠图换底，直接使用照片自带的背景。
                    </p>
                  )}
                  {!hasCutout && (
                    <p className="background-fallback-note">
                      <Info size={11} />
                      未能识别人像，已按原图背景显示；背景色暂不改变原图。
                    </p>
                  )}
                </div>
                <div className="settings-section separated adjustment-section">
                  <div className="section-heading">
                    <h2>画面调整</h2>
                    <button className="reset-link" onClick={reset}>
                      <RotateCcw size={12} />
                      重置
                    </button>
                  </div>
                  <ZoomControl
                    transform={transform}
                    setTransform={setTransform}
                    id="editor-zoom"
                  />
                  <PositionControl setTransform={setTransform} />
                </div>
                <div className="settings-section separated export-section">
                  <div className="section-heading">
                    <h2>导出规格</h2>
                    <span className="locked-label">
                      <LockKeyhole size={11} />
                      标准规格
                    </span>
                  </div>
                  <dl className="spec-list">
                    <div>
                      <dt>照片尺寸</dt>
                      <dd>
                        480 × 640 <span>px</span>
                        <Check size={12} />
                      </dd>
                    </div>
                    <div>
                      <dt>文件格式</dt>
                      <dd>
                        JPG
                        <Check size={12} />
                      </dd>
                    </div>
                    <div>
                      <dt>文件大小</dt>
                      <dd>
                        20–40 <span>KB</span>
                        <Check size={12} />
                      </dd>
                    </div>
                  </dl>
                  <p className="compression-note">
                    <Sparkles size={11} />
                    自动优化画质与文件大小
                  </p>
                </div>
                <motion.button
                  className="primary-button export-button"
                  onClick={openExport}
                  disabled={!cutout || processing}
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.985 }}
                >
                  <Download size={17} />
                  <span>导出证件照</span>
                  <ArrowRight size={17} />
                </motion.button>
                <p className="export-privacy">
                  <ShieldCheck size={12} />
                  无需登录，免费导出
                </p>
              </section>
            </motion.div>
          ) : (
            <motion.section
              className="history-section"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <div className="history-heading">
                <h2>
                  我的照片 <span>{history.length}</span>
                </h2>
                {history.length > 0 && <span>最近 20 次导出</span>}
              </div>
              {history.length === 0 ? (
                <div className="empty-history">
                  <span className="empty-history-icon">
                    <FileImage size={35} strokeWidth={1.3} />
                  </span>
                  <h3>还没有导出的照片</h3>
                  <p>认真制作的第一张证件照，就从这里开始。</p>
                  <button
                    className="primary-button"
                    onClick={() => setView("editor")}
                  >
                    去制作证件照
                    <ArrowRight size={16} />
                  </button>
                </div>
              ) : (
                <div className="history-grid">
                  {history.map((record) => (
                    <article className="history-item" key={record.id}>
                      <button
                        className="history-image-button"
                        title="下载这张证件照"
                        onClick={() =>
                          downloadFile(record.dataUrl, record.name)
                        }
                      >
                        <img
                          src={record.dataUrl}
                          alt={`${record.background}证件照`}
                        />
                      </button>
                      <div className="history-item-info">
                        <strong>{record.background}证件照</strong>
                        <span>
                          480 × 640 px · {(record.size / 1024).toFixed(1)} KB
                        </span>
                        <small>
                          {new Date(record.date).toLocaleString("zh-CN", {
                            month: "2-digit",
                            day: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </small>
                        <div className="history-item-actions">
                          <button
                            onClick={() =>
                              downloadFile(record.dataUrl, record.name)
                            }
                          >
                            <Download size={14} />
                            下载 JPG
                          </button>
                          <button
                            title="删除此记录"
                            aria-label="删除此记录"
                            onClick={() =>
                              setHistory((current) =>
                                current.filter((item) => item.id !== record.id),
                              )
                            }
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </motion.section>
          )}
          <footer className="main-footer">
            <span>方寸之间，自有你的模样。</span>
            <span>
              用心做好每一张证件照<span className="footer-dot">·</span>FANGCUN
              STUDIO
            </span>
          </footer>
        </main>
      </div>
      {dialog === "guide" && (
        <Modal
          title="一张好照片，只需三步"
          subtitle="把复杂交给方寸，把自然留给自己。"
          onClose={() => setDialog(null)}
        >
          <div className="guide-content">
            <div className="guide-step">
              <span>01</span>
              <div>
                <h3>上传一张清晰的正面照片</h3>
                <p>
                  推荐光线均匀、五官清晰的半身照。支持 JPG、PNG 和
                  WebP，文件不超过 25MB。人像背景会自动去除。上传后可在
                  预览下方看到清晰度得分、判定标准和改进建议。
                </p>
              </div>
            </div>
            <div className="guide-step">
              <span>02</span>
              <div>
                <h3>换个背景，调整到刚刚好</h3>
                <p>
                  选择浅蓝、白色或浅灰背景。拖动照片调整位置，使用滚轮或滑块缩放，也可用方向键微调。
                </p>
                <p>
                  红色网格为 6 列 × 8 行，每格对应 80 × 80
                  像素。建议头部居中，头顶留出适当空间。
                </p>
              </div>
            </div>
            <div className="guide-step">
              <span>03</span>
              <div>
                <h3>确认预览，下载合规证件照</h3>
                <p>
                  导出前仍可手动调整。照片固定为 480 × 640 像素、JPG
                  格式，自动压缩至 20–40KB。辅助网格不会写入照片。
                </p>
              </div>
            </div>
            <div className="guide-privacy">
              <ShieldCheck size={18} />
              <p>照片不离开你的设备。导出记录仅存于当前浏览器，可随时删除。</p>
            </div>
            <button
              className="primary-button"
              onClick={() => {
                setDialog(null);
                setView("editor");
              }}
            >
              开始制作
              <ArrowRight size={16} />
            </button>
          </div>
        </Modal>
      )}
      {(dialog === "preview" || dialog === "export") && (
        <Modal
          wide
          title={
            dialog === "export"
              ? "最后看一眼，刚刚好。"
              : "每一寸细节，都看得清。"
          }
          subtitle={
            dialog === "export"
              ? "拖动照片微调位置，确认后即可下载。"
              : "支持拖动、滚轮缩放和方向键微调。"
          }
          onClose={() => setDialog(null)}
        >
          <div className="export-dialog-body">
            <div className="modal-photo-area">
              <div className="modal-photo-wrapper">
                <PhotoCanvas
                  empty={sampleFailed}
                  source={displaySource}
                  background={background.color}
                  transform={transform}
                  setTransform={setTransform}
                  grid={grid}
                />
              </div>
              <span className="modal-photo-caption">
                <Move size={12} />
                可直接拖动照片调整位置
              </span>
            </div>
            <div className="export-dialog-settings">
              <div className="export-ready-icon">
                {exported ? <Check size={23} /> : <ScanFace size={23} />}
              </div>
              <h3>
                {exported ? "你的照片，已准备就绪" : "自然的你，就是最好的样子"}
              </h3>
              <p className="export-dialog-description">
                {isSample
                  ? "当前使用示例照片，你也可以返回上传自己的照片。"
                  : fileName}
              </p>
              <div className="export-modal-grid-toggle">
                <span>
                  <Grid2X2 size={14} />
                  红色辅助网格
                </span>
                <Toggle
                  checked={grid}
                  onChange={() => setGrid(!grid)}
                  label="预览中显示红色网格"
                />
              </div>
              <ZoomControl
                transform={transform}
                setTransform={setTransform}
                id="modal-zoom"
              />
              <PositionControl setTransform={setTransform} />
              <button className="modal-center-button" onClick={reset}>
                <RotateCcw size={13} />
                重置构图
              </button>
              <dl className="spec-list modal-specs">
                <div>
                  <dt>照片尺寸</dt>
                  <dd>480 × 640 px</dd>
                </div>
                <div>
                  <dt>背景颜色</dt>
                  <dd>
                    <span
                      className={`tiny-swatch${keepOriginalBackground ? " is-original" : ""}`}
                      style={{ backgroundColor: background.color }}
                    />
                    {keepOriginalBackground
                      ? "原图背景（照片自带）"
                      : hasCutout
                        ? background.name
                        : "原图背景"}
                  </dd>
                </div>
                <div>
                  <dt>JPG 文件大小</dt>
                  <dd className="actual-file-size">
                    {dialog === "export" ? (
                      compressing ? (
                        <>
                          <LoaderCircle size={12} className="spin" />
                          优化中
                        </>
                      ) : exportBlob ? (
                        <>
                          {(exportBlob.size / 1024).toFixed(1)} KB
                          <Check size={12} />
                        </>
                      ) : (
                        "等待生成"
                      )
                    ) : (
                      "20–40 KB"
                    )}
                  </dd>
                </div>
              </dl>
              {dialog === "export" ? (
                <button
                  className="primary-button modal-download"
                  onClick={() => void savePhoto()}
                  disabled={!exportBlob || compressing || saving}
                >
                  {compressing || saving ? (
                    <LoaderCircle size={16} className="spin" />
                  ) : exported ? (
                    <Check size={16} />
                  ) : (
                    <Download size={16} />
                  )}
                  {compressing
                    ? "正在优化照片…"
                    : saving
                      ? "正在导出…"
                      : exported
                        ? "再次下载 JPG"
                        : "下载 JPG 照片"}
                </button>
              ) : (
                <button
                  className="primary-button modal-download"
                  onClick={openExport}
                >
                  确认并导出
                  <ArrowRight size={16} />
                </button>
              )}
              <p className="modal-export-note">
                <ShieldCheck size={12} />
                导出照片不包含红色网格
              </p>
            </div>
          </div>
        </Modal>
      )}
      <AnimatePresence>
        {notice && (
          <motion.div
            className={`toast ${notice.error ? "toast-error" : ""}`}
            initial={{ opacity: 0, y: 15, x: "-50%" }}
            animate={{ opacity: 1, y: 0, x: "-50%" }}
            exit={{ opacity: 0, y: 8, x: "-50%" }}
            role={notice.error ? "alert" : "status"}
          >
            {notice.error ? <Info size={17} /> : <Check size={17} />}
            <span>{notice.text}</span>
            <button onClick={() => setNotice(null)} aria-label="关闭提示">
              <X size={14} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AppContent />
    </MotionConfig>
  );
}
