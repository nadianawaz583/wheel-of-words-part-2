import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Video,
  Upload,
  RotateCw,
  RefreshCw,
  Sparkles,
  Type,
  Brush,
  Zap,
  Timer,
  Music,
  MapPin,
  Check,
  Trash2,
} from 'lucide-react';
import { api, readFileAsDataUrl, uploadMediaDataUrl } from '../lib/api';
import { useApp } from '../context/AppContext';

const FILTERS = [
  { id: 'none', label: 'Original', css: 'none' },
  { id: 'beauty', label: 'Beauty', css: 'brightness(1.06) contrast(0.95) saturate(1.12)' },
  { id: 'vintage', label: 'Vintage', css: 'sepia(0.32) contrast(1.08) brightness(0.96)' },
  { id: 'bw', label: 'B&W', css: 'grayscale(1) contrast(1.18)' },
  { id: 'cinematic', label: 'Cinematic', css: 'contrast(1.16) saturate(1.12) brightness(0.95)' },
  { id: 'warm', label: 'Warm', css: 'sepia(0.18) saturate(1.25) brightness(1.03)' },
  { id: 'cool', label: 'Cool', css: 'hue-rotate(14deg) saturate(0.92) contrast(1.05)' },
  { id: 'portrait', label: 'Portrait', css: 'contrast(1.08) brightness(1.04) saturate(1.08)' },
  { id: 'blur', label: 'Soft Blur', css: 'blur(2px) brightness(1.02)' },
];

const SOUND_TRACKS = [
  { name: 'Morning Horizon', artist: 'Marcus Vance' },
  { name: 'Rain on Tin Roof', artist: 'Maya Lin & Marcus' },
  { name: 'Kiln Hum Lo-Fi', artist: 'Studio Acoustics' },
  { name: 'Midnight Tape 08', artist: 'Wheel Studio' },
];

export function CreateStudioView() {
  const { user, setActiveTab, setShowAuthModal, notify } = useApp();
  const [publishKind, setPublishKind] = useState<'post' | 'story' | 'short'>('post');
  const [sourceMode, setSourceMode] = useState<'upload' | 'camera'>('upload');

  // Camera state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [flashOn, setFlashOn] = useState(false);
  const [timerSec, setTimerSec] = useState<0 | 3 | 10>(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const [recording, setRecording] = useState(false);
  const [cameraError, setCameraError] = useState('');

  // Media items (supports carousel!)
  const [items, setItems] = useState<{ dataUrl: string; type: 'image' | 'video'; filter: string }[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);

  // Creative Editor controls
  const [filterId, setFilterId] = useState('none');
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [rotation, setRotation] = useState(0);
  const [overlayText, setOverlayText] = useState('');
  const [overlayColor, setOverlayColor] = useState('#FFFFFF');
  const [sticker, setSticker] = useState('');
  const [drawMode, setDrawMode] = useState(false);
  const [brushColor, setBrushColor] = useState('#F43F5E');
  const drawCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);

  // Post / Story / Short metadata
  const [caption, setCaption] = useState('');
  const [location, setLocation] = useState('');
  const [soundIdx, setSoundIdx] = useState<number>(-1);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [audience, setAudience] = useState<'public' | 'close_friends'>('public');
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptA, setPollOptA] = useState('Yes');
  const [pollOptB, setPollOptB] = useState('No');
  const [questionPrompt, setQuestionPrompt] = useState('');
  const [highlightTitle, setHighlightTitle] = useState('');
  const [publishing, setPublishing] = useState(false);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
  };

  useEffect(() => {
    if (sourceMode !== 'camera') {
      stopCamera();
      return;
    }
    let cancelled = false;
    setCameraError('');
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode }, audio: true })
      .then(stream => {
        if (cancelled) {
          stream.getTracks().forEach(t => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      })
      .catch(() => {
        setCameraError('Camera access unavailable or denied. Use File Upload or check browser permissions.');
      });
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [sourceMode, facingMode]);

  const takePhotoNow = () => {
    const vid = videoRef.current;
    if (!vid) return;
    const canvas = document.createElement('canvas');
    canvas.width = vid.videoWidth || 720;
    canvas.height = vid.videoHeight || 960;
    const ctx = canvas.getContext('2d')!;
    if (zoom > 1) {
      const sw = canvas.width / zoom;
      const sh = canvas.height / zoom;
      ctx.drawImage(vid, (canvas.width - sw) / 2, (canvas.height - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height);
    } else {
      ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
    }
    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    setItems(prev => [...prev, { dataUrl, type: 'image', filter: filterId }]);
    setActiveIdx(items.length);
    setSourceMode('upload');
  };

  const handleCapturePhoto = () => {
    if (timerSec === 0) {
      takePhotoNow();
      return;
    }
    let left = timerSec;
    setCountdown(left);
    const iv = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearInterval(iv);
        setCountdown(null);
        takePhotoNow();
      } else {
        setCountdown(left);
      }
    }, 1000);
  };

  const toggleRecordVideo = () => {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }
    if (!streamRef.current) return;
    const chunks: BlobPart[] = [];
    const rec = new MediaRecorder(streamRef.current);
    rec.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
    rec.onstop = () => {
      const blob = new Blob(chunks, { type: 'video/webm' });
      const reader = new FileReader();
      reader.onload = () => {
        setItems(prev => [...prev, { dataUrl: String(reader.result), type: 'video', filter: filterId }]);
        setActiveIdx(items.length);
        setSourceMode('upload');
      };
      reader.readAsDataURL(blob);
    };
    recorderRef.current = rec;
    rec.start();
    setRecording(true);
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      const dataUrl = await readFileAsDataUrl(file);
      const isVid = file.type.startsWith('video/');
      setItems(prev => [...prev, { dataUrl, type: isVid ? 'video' : 'image', filter: filterId }]);
    }
  };

  // Drawing canvas pointer handlers
  const handleDrawPointer = (e: React.PointerEvent<HTMLCanvasElement>, action: 'down' | 'move' | 'up') => {
    if (!drawMode) return;
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    if (action === 'down') {
      isDrawingRef.current = true;
      ctx.beginPath();
      ctx.moveTo(x, y);
    } else if (action === 'move' && isDrawingRef.current) {
      ctx.strokeStyle = brushColor;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.lineTo(x, y);
      ctx.stroke();
    } else if (action === 'up') {
      isDrawingRef.current = false;
    }
  };

  // Render final edited image onto an offscreen canvas so filters, rotation, text, sticker & drawing persist!
  const bakeEditedImage = async (item: { dataUrl: string; type: 'image' | 'video'; filter: string }): Promise<string> => {
    if (item.type === 'video') return item.dataUrl;
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const swap = rotation % 180 !== 0;
        const w = swap ? img.height : img.width;
        const h = swap ? img.width : img.height;
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(w, 1280);
        canvas.height = Math.round((canvas.width / w) * h);
        const ctx = canvas.getContext('2d')!;
        const fCss = FILTERS.find(f => f.id === filterId)?.css || 'none';
        ctx.filter = `${fCss === 'none' ? '' : fCss} brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`.trim();
        ctx.save();
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate((rotation * Math.PI) / 180);
        const drawW = swap ? canvas.height : canvas.width;
        const drawH = swap ? canvas.width : canvas.height;
        ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
        ctx.restore();
        ctx.filter = 'none';

        if (drawCanvasRef.current) {
          ctx.drawImage(drawCanvasRef.current, 0, 0, canvas.width, canvas.height);
        }
        if (overlayText.trim()) {
          ctx.font = 'bold 34px Plus Jakarta Sans, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = 'rgba(0,0,0,0.45)';
          ctx.fillText(overlayText, canvas.width / 2 + 2, canvas.height - 46);
          ctx.fillStyle = overlayColor;
          ctx.fillText(overlayText, canvas.width / 2, canvas.height - 48);
        }
        if (sticker) {
          ctx.font = '56px sans-serif';
          ctx.fillText(sticker, canvas.width - 72, 76);
        }
        resolve(canvas.toDataURL('image/jpeg', 0.9));
      };
      img.src = item.dataUrl;
    });
  };

  const handlePublish = async () => {
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    if (items.length === 0 && publishKind !== 'post') {
      notify('Add or capture a photo or video first', 'error');
      return;
    }
    if (items.length === 0 && !caption.trim()) {
      notify('Write a caption or attach media', 'error');
      return;
    }

    setPublishing(true);
    try {
      const uploadedMedia: { url: string; type: 'image' | 'video'; filter: string }[] = [];
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const finalDataUrl = i === activeIdx ? await bakeEditedImage(it) : it.dataUrl;
        const up = await uploadMediaDataUrl(finalDataUrl, `creation_${i}`);
        uploadedMedia.push({ url: up.url, type: it.type, filter: filterId });
      }

      const sound = soundIdx >= 0 ? SOUND_TRACKS[soundIdx] : null;

      if (publishKind === 'story') {
        await api('/api/stories', {
          method: 'POST',
          body: JSON.stringify({
            mediaUrl: uploadedMedia[0].url,
            mediaType: uploadedMedia[0].type,
            caption,
            audience,
            highlightTitle: highlightTitle.trim() || undefined,
            overlays: {
              text: overlayText || undefined,
              location: location || undefined,
              music: sound ? `${sound.name} · ${sound.artist}` : undefined,
              sticker: sticker || undefined,
              poll: pollQuestion.trim()
                ? {
                    question: pollQuestion.trim(),
                    options: [
                      { id: 'a', text: pollOptA || 'Yes', votes: [] },
                      { id: 'b', text: pollOptB || 'No', votes: [] },
                    ],
                  }
                : undefined,
              questionBox: questionPrompt.trim()
                ? { prompt: questionPrompt.trim(), answers: [] }
                : undefined,
            },
          }),
        });
        notify('Story published (live for 24 hours)', 'success');
        setActiveTab('home');
      } else {
        await api('/api/posts', {
          method: 'POST',
          body: JSON.stringify({
            caption,
            media: uploadedMedia,
            location,
            isShort: publishKind === 'short',
            soundName: sound?.name || '',
            soundArtist: sound?.artist || '',
            playbackSpeed,
          }),
        });
        notify(publishKind === 'short' ? 'Short published!' : 'Post shared to feed!', 'success');
        setActiveTab(publishKind === 'short' ? 'shorts' : 'home');
      }
    } catch (err: any) {
      notify(err.message || 'Publish failed', 'error');
    } finally {
      setPublishing(false);
    }
  };

  const activeItem = items[activeIdx];
  const combinedFilter = `${FILTERS.find(f => f.id === filterId)?.css === 'none' ? '' : FILTERS.find(f => f.id === filterId)?.css} brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`.trim();

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header & Target Kind */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Creative Studio</h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Capture, edit, filter, and publish posts, 24h stories, or vertical shorts.
          </p>
        </div>

        <div className="flex gap-1 p-1 bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl">
          {(['post', 'story', 'short'] as const).map(kind => (
            <button
              key={kind}
              type="button"
              onClick={() => setPublishKind(kind)}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors whitespace-nowrap ${
                publishKind === kind
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-50 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              {kind}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Viewport: Camera or Preview Canvas */}
        <div className="lg:col-span-7 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSourceMode('upload')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border ${
                  sourceMode === 'upload'
                    ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                    : 'border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <Upload className="w-3.5 h-3.5" /> Upload / Edit
              </button>
              <button
                type="button"
                onClick={() => setSourceMode('camera')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border ${
                  sourceMode === 'camera'
                    ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                    : 'border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <Camera className="w-3.5 h-3.5" /> Camera
              </button>
            </div>

            <label className="px-3.5 py-2 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold cursor-pointer">
              Add Media
              <input type="file" accept="image/*,video/*" multiple onChange={handleFileSelect} className="hidden" />
            </label>
          </div>

          {sourceMode === 'camera' ? (
            <div className="relative rounded-2xl overflow-hidden bg-black aspect-[4/5] max-h-[500px] flex items-center justify-center">
              {cameraError ? (
                <div className="p-6 text-center text-white text-sm space-y-2">
                  <Camera className="w-8 h-8 mx-auto text-zinc-400" />
                  <p>{cameraError}</p>
                </div>
              ) : (
                <>
                  <video
                    ref={videoRef}
                    autoPlay
                    muted
                    playsInline
                    style={{ transform: `scale(${zoom})`, filter: combinedFilter }}
                    className={`w-full h-full object-cover ${flashOn ? 'brightness-125' : ''}`}
                  />
                  {countdown !== null && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/40 text-white text-6xl font-bold font-mono-num">
                      {countdown}
                    </div>
                  )}
                  <div className="absolute top-3 right-3 flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => setFacingMode(f => (f === 'user' ? 'environment' : 'user'))}
                      className="w-9 h-9 rounded-full bg-black/60 text-white flex items-center justify-center"
                      title="Switch camera"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setFlashOn(f => !f)}
                      className={`w-9 h-9 rounded-full flex items-center justify-center ${flashOn ? 'bg-amber-400 text-black' : 'bg-black/60 text-white'}`}
                      title="Toggle flash"
                    >
                      <Zap className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setTimerSec(t => (t === 0 ? 3 : t === 3 ? 10 : 0))}
                      className="px-2 py-1 rounded-full bg-black/60 text-white text-[11px] font-mono-num flex items-center gap-1"
                      title="Timer"
                    >
                      <Timer className="w-3 h-3" /> {timerSec}s
                    </button>
                  </div>

                  <div className="absolute bottom-4 inset-x-4 flex items-center justify-between">
                    <div className="flex items-center gap-2 bg-black/60 px-3 py-1.5 rounded-full text-white text-xs">
                      <span>Zoom</span>
                      <input
                        type="range"
                        min={1}
                        max={2.5}
                        step={0.1}
                        value={zoom}
                        onChange={e => setZoom(Number(e.target.value))}
                        className="w-20 accent-rose-500"
                      />
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={handleCapturePhoto}
                        className="w-14 h-14 rounded-full bg-white border-4 border-zinc-300 flex items-center justify-center hover:scale-105 transition-transform"
                        title="Capture Photo"
                      >
                        <Camera className="w-5 h-5 text-zinc-900" />
                      </button>
                      <button
                        type="button"
                        onClick={toggleRecordVideo}
                        className={`w-12 h-12 rounded-full flex items-center justify-center text-white ${
                          recording ? 'bg-rose-600 animate-pulse' : 'bg-zinc-800 border border-zinc-600'
                        }`}
                        title="Record Video"
                      >
                        <Video className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          ) : activeItem ? (
            <div className="space-y-3">
              <div className="relative rounded-2xl overflow-hidden bg-zinc-950 aspect-[4/3] max-h-[460px] flex items-center justify-center">
                {activeItem.type === 'video' ? (
                  <video
                    src={activeItem.dataUrl}
                    controls
                    style={{ filter: combinedFilter, transform: `rotate(${rotation}deg)` }}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <>
                    <img
                      src={activeItem.dataUrl}
                      alt="Preview"
                      style={{ filter: combinedFilter, transform: `rotate(${rotation}deg)` }}
                      className="w-full h-full object-contain"
                    />
                    <canvas
                      ref={drawCanvasRef}
                      width={720}
                      height={540}
                      onPointerDown={e => handleDrawPointer(e, 'down')}
                      onPointerMove={e => handleDrawPointer(e, 'move')}
                      onPointerUp={e => handleDrawPointer(e, 'up')}
                      className={`absolute inset-0 w-full h-full ${drawMode ? 'cursor-crosshair' : 'pointer-events-none'}`}
                    />
                    {overlayText && (
                      <div
                        style={{ color: overlayColor }}
                        className="absolute bottom-6 inset-x-4 text-center font-bold text-xl drop-shadow-lg pointer-events-none"
                      >
                        {overlayText}
                      </div>
                    )}
                    {sticker && (
                      <div className="absolute top-5 right-5 text-4xl pointer-events-none">{sticker}</div>
                    )}
                  </>
                )}
              </div>

              {items.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {items.map((it, idx) => (
                    <div key={idx} className="relative shrink-0">
                      <button
                        type="button"
                        onClick={() => setActiveIdx(idx)}
                        className={`w-16 h-16 rounded-xl overflow-hidden border-2 ${
                          idx === activeIdx ? 'border-rose-600' : 'border-transparent'
                        }`}
                      >
                        {it.type === 'video' ? (
                          <video src={it.dataUrl} className="w-full h-full object-cover" />
                        ) : (
                          <img src={it.dataUrl} alt="" className="w-full h-full object-cover" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setItems(prev => prev.filter((_, i) => i !== idx));
                          setActiveIdx(0);
                        }}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-zinc-900 text-white flex items-center justify-center"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <label className="border-2 border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl h-80 flex flex-col items-center justify-center gap-3 cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-950/60 transition-colors">
              <Sparkles className="w-9 h-9 text-rose-500" />
              <div className="text-center">
                <p className="text-sm font-semibold">Drop photos or videos here</p>
                <p className="text-xs text-zinc-500 mt-1">Supports carousels, vertical shorts, and live camera capture</p>
              </div>
              <input type="file" accept="image/*,video/*" multiple onChange={handleFileSelect} className="hidden" />
            </label>
          )}

          {/* Filter & Editing Tools Strip */}
          {activeItem && (
            <div className="space-y-4 pt-2 border-t border-zinc-100 dark:border-zinc-800">
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                {FILTERS.map(f => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilterId(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 border transition-colors ${
                      filterId === f.id
                        ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                        : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-zinc-500">Brightness {brightness}%</span>
                  <input type="range" min={50} max={150} value={brightness} onChange={e => setBrightness(Number(e.target.value))} className="w-full accent-rose-500" />
                </label>
                <label className="space-y-1">
                  <span className="text-zinc-500">Contrast {contrast}%</span>
                  <input type="range" min={50} max={150} value={contrast} onChange={e => setContrast(Number(e.target.value))} className="w-full accent-rose-500" />
                </label>
                <label className="space-y-1">
                  <span className="text-zinc-500">Saturation {saturation}%</span>
                  <input type="range" min={0} max={180} value={saturation} onChange={e => setSaturation(Number(e.target.value))} className="w-full accent-rose-500" />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRotation(r => (r + 90) % 360)}
                  className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium flex items-center gap-1.5"
                >
                  <RotateCw className="w-3.5 h-3.5" /> Rotate
                </button>
                <button
                  type="button"
                  onClick={() => setDrawMode(d => !d)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 ${
                    drawMode ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-600' : 'border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  <Brush className="w-3.5 h-3.5" /> {drawMode ? 'Drawing On' : 'Draw'}
                </button>
                {drawMode && (
                  <div className="flex items-center gap-1.5">
                    {['#F43F5E', '#FFFFFF', '#F59E0B', '#10B981', '#6366F1'].map(c => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setBrushColor(c)}
                        style={{ backgroundColor: c }}
                        className={`w-5 h-5 rounded-full border ${brushColor === c ? 'ring-2 ring-zinc-900 dark:ring-white' : 'border-zinc-300'}`}
                      />
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        const ctx = drawCanvasRef.current?.getContext('2d');
                        if (ctx && drawCanvasRef.current) ctx.clearRect(0, 0, drawCanvasRef.current.width, drawCanvasRef.current.height);
                      }}
                      className="text-xs text-zinc-500 underline ml-1"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="relative">
                  <Type className="w-4 h-4 text-zinc-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={overlayText}
                    onChange={e => setOverlayText(e.target.value)}
                    placeholder="Text overlay..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
                  />
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto">
                  {['', '✨', '🔥', '🎧', '📍', '🌸', '⚡'].map(st => (
                    <button
                      key={st || 'none'}
                      type="button"
                      onClick={() => setSticker(st)}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs ${
                        sticker === st ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40' : 'border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      {st || 'No sticker'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Form: Details & Publishing */}
        <div className="lg:col-span-5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-semibold">Details & Audience</h2>

          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1">Caption, #hashtags, and @mentions</label>
            <textarea
              rows={4}
              value={caption}
              onChange={e => setCaption(e.target.value)}
              placeholder="Write something expressive... Tag friends with @username and topics with #tag"
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          <div className="relative">
            <MapPin className="w-4 h-4 text-zinc-400 absolute left-3.5 top-2.5" />
            <input
              type="text"
              value={location}
              onChange={e => setLocation(e.target.value)}
              placeholder="Add location (e.g. Shinjuku, Tokyo)"
              className="w-full pl-9 pr-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-500 mb-1 flex items-center gap-1.5">
              <Music className="w-3.5 h-3.5" /> Sound / Music Overlay
            </label>
            <select
              value={soundIdx}
              onChange={e => setSoundIdx(Number(e.target.value))}
              className="w-full px-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
            >
              <option value={-1}>No background music</option>
              {SOUND_TRACKS.map((t, i) => (
                <option key={t.name} value={i}>{t.name} — {t.artist}</option>
              ))}
            </select>
          </div>

          {publishKind === 'short' && (
            <div>
              <label className="block text-xs font-medium text-zinc-500 mb-1">Default Playback Speed</label>
              <div className="flex gap-2">
                {[0.5, 1, 1.5, 2].map(sp => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => setPlaybackSpeed(sp)}
                    className={`flex-1 py-2 rounded-xl border text-xs font-mono-num font-semibold ${
                      playbackSpeed === sp ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-600' : 'border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    {sp}x
                  </button>
                ))}
              </div>
            </div>
          )}

          {publishKind === 'story' && (
            <div className="space-y-3 pt-2 border-t border-zinc-100 dark:border-zinc-800">
              <div>
                <label className="block text-xs font-medium text-zinc-500 mb-1">Story Audience</label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setAudience('public')}
                    className={`flex-1 py-2 rounded-xl border text-xs font-semibold ${
                      audience === 'public' ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-600' : 'border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    All Followers
                  </button>
                  <button
                    type="button"
                    onClick={() => setAudience('close_friends')}
                    className={`flex-1 py-2 rounded-xl border text-xs font-semibold ${
                      audience === 'close_friends' ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600' : 'border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    Close Friends
                  </button>
                </div>
              </div>

              <input
                type="text"
                value={pollQuestion}
                onChange={e => setPollQuestion(e.target.value)}
                placeholder="Optional Poll Sticker question..."
                className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
              />
              {pollQuestion && (
                <div className="grid grid-cols-2 gap-2">
                  <input value={pollOptA} onChange={e => setPollOptA(e.target.value)} placeholder="Option A" className="px-3 py-1.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs" />
                  <input value={pollOptB} onChange={e => setPollOptB(e.target.value)} placeholder="Option B" className="px-3 py-1.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs" />
                </div>
              )}

              <input
                type="text"
                value={questionPrompt}
                onChange={e => setQuestionPrompt(e.target.value)}
                placeholder="Optional Question Box prompt..."
                className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
              />
              <input
                type="text"
                value={highlightTitle}
                onChange={e => setHighlightTitle(e.target.value)}
                placeholder="Pin to Highlight name (optional)"
                className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs"
              />
            </div>
          )}

          <button
            type="button"
            disabled={publishing}
            onClick={handlePublish}
            className="w-full py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            <Check className="w-4 h-4" />
            {publishing ? 'Publishing...' : `Publish ${publishKind.charAt(0).toUpperCase() + publishKind.slice(1)}`}
          </button>
        </div>
      </div>
    </div>
  );
}
