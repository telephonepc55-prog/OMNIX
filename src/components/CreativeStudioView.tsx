import { useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  FileText,
  Film,
  Image as ImageIcon,
  Mic,
  MicOff,
  Music,
  Save,
  Upload,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import { MarkdownView } from './MarkdownView';
import { inferMimeTypeFromName, toFriendlyErrorMessage } from '../lib/omnixEngine';
import type { AgentId, CoreActivityState } from '../types/omnix';

interface CreativeStudioViewProps {
  language: string;
  onCoreStateChange: (state: CoreActivityState, agents: AgentId[], task: string, progress: number) => void;
  onRecordActivity: (label: string) => void;
  onSaveFile: (name: string, kind: 'document' | 'image' | 'audio' | 'data', content: string) => void;
}

type StudioTab = 'image' | 'video' | 'audio' | 'document';

export function CreativeStudioView({
  language,
  onCoreStateChange,
  onRecordActivity,
  onSaveFile,
}: CreativeStudioViewProps) {
  const [tab, setTab] = useState<StudioTab>('image');
  const [errorMsg, setErrorMsg] = useState('');

  // Image Studio State
  const [svgPrompt, setSvgPrompt] = useState('');
  const [svgCategory, setSvgCategory] = useState<'logo' | 'illustration' | 'thumbnail' | 'concept'>('logo');
  const [svgRatio, setSvgRatio] = useState<'1:1' | '16:9' | '4:3'>('1:1');
  const [svgResult, setSvgResult] = useState<{ title: string; rationale: string; palette: string[]; svgCode: string } | null>(null);
  const [isGenSvg, setIsGenSvg] = useState(false);

  const [uploadedImg, setUploadedImg] = useState<{ name: string; mimeType: string; base64: string; url: string } | null>(null);
  const [visionPrompt, setVisionPrompt] = useState('Describe visual composition, palette, and UI/design improvements.');
  const [visionResult, setVisionResult] = useState('');
  const [isAnalyzingImg, setIsAnalyzingImg] = useState(false);
  const [bgThreshold, setBgThreshold] = useState(235);
  const [hasProcessedCanvas, setHasProcessedCanvas] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Audio Studio State
  const [ttsText, setTtsText] = useState('Welcome to OMNIX Creative Studio. High-precision voice synthesis is online.');
  const [ttsVoice, setTtsVoice] = useState('Kore');
  const [ttsMulti, setTtsMulti] = useState(false);
  const [ttsSecondText, setTtsSecondText] = useState('Ready to generate multi-speaker audio and voiceovers.');
  const [ttsAudioUrl, setTtsAudioUrl] = useState('');
  const [isGenTts, setIsGenTts] = useState(false);
  const [isRecAudio, setIsRecAudio] = useState(false);
  const [transcript, setTranscript] = useState('');
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // Video & Document Studio State
  const [videoTopic, setVideoTopic] = useState('');
  const [storyboard, setStoryboard] = useState<{
    title?: string;
    subtitle?: string;
    sections?: Array<{ heading: string; body: string; meta?: string }>;
    srtCaptions?: string;
  } | null>(null);
  const [isGenVideo, setIsGenVideo] = useState(false);

  const [docType, setDocType] = useState<'report' | 'presentation' | 'spreadsheet' | 'word'>('report');
  const [docTopic, setDocTopic] = useState('');
  const [docResult, setDocResult] = useState<{
    title?: string;
    subtitle?: string;
    sections?: Array<{ heading: string; body: string; meta?: string }>;
    columns?: string[];
    rows?: string[][];
  } | null>(null);
  const [isGenDoc, setIsGenDoc] = useState(false);

  // 1. SVG Vector Forge
  const handleGenerateSvg = async () => {
    if (!svgPrompt.trim() || isGenSvg) return;
    setIsGenSvg(true);
    setErrorMsg('');
    onCoreStateChange('EXECUTING', ['design', 'creative'], `Synthesizing SVG ${svgCategory}`, 45);
    try {
      const resp = await fetch('/api/omnix/creative/svg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: svgPrompt.trim(), category: svgCategory, aspectRatio: svgRatio }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'SVG generation failed.');
      setSvgResult(data);
      onRecordActivity(`Generated SVG ${svgCategory}`);
      onCoreStateChange('IDLE', ['design'], 'SVG graphic ready', 100);
    } catch (err) {
      setErrorMsg(toFriendlyErrorMessage(err, 'Unable to generate vector graphic. Please try again.'));
      onCoreStateChange('IDLE', ['design'], 'SVG error', 0);
    } finally {
      setIsGenSvg(false);
    }
  };

  const handleImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('Image exceeds 10 MB upload limit.');
      return;
    }
    setErrorMsg('');
    const mimeType = inferMimeTypeFromName(file.name, file.type);
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result || '');
      const base64 = url.split(',')[1] || '';
      setUploadedImg({ name: file.name, mimeType, base64, url });
      setHasProcessedCanvas(false);
      setVisionResult('');
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveLightBg = () => {
    if (!uploadedImg || !canvasRef.current) return;
    const img = new Image();
    img.onload = () => {
      const canvas = canvasRef.current!;
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = imageData.data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i] >= bgThreshold && d[i + 1] >= bgThreshold && d[i + 2] >= bgThreshold) {
          d[i + 3] = 0;
        }
      }
      ctx.putImageData(imageData, 0, 0);
      setHasProcessedCanvas(true);
      onRecordActivity('Removed background on Canvas');
    };
    img.onerror = () => {
      setErrorMsg('Unable to decode the uploaded image on Canvas.');
    };
    img.src = uploadedImg.url;
  };

  const handleDownloadProcessedPng = () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasProcessedCanvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    const baseName = (uploadedImg?.name || 'image').replace(/\.[^.]+$/, '');
    a.download = `${baseName}-nobg.png`;
    a.click();
    onSaveFile(`${baseName}-nobg.png`, 'image', dataUrl.slice(0, 30000));
  };

  const handleAnalyzeImage = async () => {
    if (!uploadedImg || isAnalyzingImg) return;
    setIsAnalyzingImg(true);
    setErrorMsg('');
    onCoreStateChange('THINKING', ['design'], 'Analyzing uploaded image', 50);
    try {
      const resp = await fetch('/api/omnix/creative/vision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          base64Data: uploadedImg.base64,
          mimeType: uploadedImg.mimeType,
          instruction: visionPrompt,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Vision analysis failed.');
      setVisionResult(data.analysis || 'No analysis returned.');
    } catch (err) {
      setErrorMsg(toFriendlyErrorMessage(err, 'Vision analysis failed. Please try again.'));
    } finally {
      setIsAnalyzingImg(false);
      onCoreStateChange('IDLE', ['design'], 'Vision analysis complete', 100);
    }
  };

  // 2. Audio TTS & STT
  const handleGenerateTts = async () => {
    if (!ttsText.trim() || isGenTts) return;
    setIsGenTts(true);
    setErrorMsg('');
    onCoreStateChange('EXECUTING', ['creative'], 'Synthesizing Gemini TTS audio', 50);
    try {
      const resp = await fetch('/api/omnix/creative/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: ttsText,
          voiceName: ttsVoice,
          multiSpeaker: ttsMulti,
          secondSpeakerText: ttsSecondText,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'TTS synthesis failed.');
      setTtsAudioUrl(`data:${data.mimeType};base64,${data.audioBase64}`);
      onRecordActivity('Synthesized WAV audio via Gemini TTS');
    } catch (err) {
      setErrorMsg(toFriendlyErrorMessage(err, 'Speech synthesis failed. Please try again.'));
    } finally {
      setIsGenTts(false);
      onCoreStateChange('IDLE', ['creative'], 'Audio ready', 100);
    }
  };

  const handleAudioFileTranscribe = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg('Audio file exceeds 15 MB upload limit.');
      return;
    }
    setErrorMsg('');
    const mimeType = inferMimeTypeFromName(file.name, file.type);
    const reader = new FileReader();
    reader.onload = async () => {
      const base64Audio = String(reader.result || '').split(',')[1] || '';
      onCoreStateChange('THINKING', ['creative'], 'Transcribing uploaded audio', 50);
      try {
        const resp = await fetch('/api/omnix/creative/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ base64Audio, mimeType }),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'Transcription failed.');
        setTranscript(data.transcript || '');
        onRecordActivity('Transcribed audio file');
      } catch (err) {
        setErrorMsg(toFriendlyErrorMessage(err, 'Audio transcription failed. Please try again.'));
      } finally {
        onCoreStateChange('IDLE', ['creative'], 'Transcription ready', 100);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleMicTranscribe = async () => {
    if (isRecAudio) {
      mediaRecRef.current?.stop();
      setIsRecAudio(false);
      return;
    }
    setErrorMsg('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      mediaRecRef.current = rec;
      setIsRecAudio(true);
      onCoreStateChange('LISTENING', ['creative'], 'Recording audio for transcription', 30);

      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
        const base64Audio = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
          reader.readAsDataURL(blob);
        });
        onCoreStateChange('THINKING', ['creative'], 'Transcribing recording', 70);
        try {
          const resp = await fetch('/api/omnix/creative/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ base64Audio, mimeType: rec.mimeType || 'audio/webm' }),
          });
          const data = await resp.json();
          if (!resp.ok) throw new Error(data.error || 'Transcription failed.');
          if (data.transcript) setTranscript(data.transcript);
        } catch (err) {
          setErrorMsg(toFriendlyErrorMessage(err, 'Recording transcription failed. Please try again.'));
        } finally {
          onCoreStateChange('IDLE', ['creative'], 'Transcription complete', 100);
        }
      };
      rec.start();
    } catch {
      setIsRecAudio(false);
      setErrorMsg('Microphone permission is required for live recording.');
    }
  };

  // 3. Video Storyboard & Captions
  const handleGenerateStoryboard = async () => {
    if (!videoTopic.trim() || isGenVideo) return;
    setIsGenVideo(true);
    setErrorMsg('');
    onCoreStateChange('EXECUTING', ['video', 'writer'], 'Building video script & storyboard', 45);
    try {
      const resp = await fetch('/api/omnix/creative/document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docType: 'video_storyboard', topic: videoTopic.trim(), language }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Storyboard generation failed.');
      setStoryboard(data);
      onRecordActivity('Created video script & SRT captions');
    } catch (err) {
      setErrorMsg(toFriendlyErrorMessage(err, 'Storyboard generation failed. Please try again.'));
    } finally {
      setIsGenVideo(false);
      onCoreStateChange('IDLE', ['video'], 'Storyboard ready', 100);
    }
  };

  // 4. Document Studio
  const handleGenerateDocument = async () => {
    if (!docTopic.trim() || isGenDoc) return;
    setIsGenDoc(true);
    setErrorMsg('');
    onCoreStateChange('EXECUTING', ['writer', 'analyst'], `Generating ${docType}`, 45);
    try {
      const resp = await fetch('/api/omnix/creative/document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docType, topic: docTopic.trim(), language }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Document generation failed.');
      setDocResult(data);
      onRecordActivity(`Generated ${docType}: ${data.title || docTopic}`);
    } catch (err) {
      setErrorMsg(toFriendlyErrorMessage(err, 'Document generation failed. Please try again.'));
    } finally {
      setIsGenDoc(false);
      onCoreStateChange('IDLE', ['writer'], 'Document ready', 100);
    }
  };

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportCsv = () => {
    if (!docResult?.columns || !docResult?.rows) return;
    const csv = [
      docResult.columns.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','),
      ...docResult.rows.map((r) =>
        (Array.isArray(r) ? r : []).map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')
      ),
    ].join('\n');
    downloadFile('omnix-sheet.csv', csv, 'text/csv');
    onSaveFile('omnix-sheet.csv', 'data', csv);
  };

  const exportWordDoc = () => {
    if (!docResult) return;
    const html = `<html><head><meta charset="utf-8"><title>${docResult.title || 'Document'}</title></head><body><h1>${docResult.title || ''}</h1><p>${docResult.subtitle || ''}</p>${(docResult.sections || []).map((s) => `<h2>${s.heading}</h2><p>${s.body}</p>`).join('')}</body></html>`;
    downloadFile('omnix-document.doc', html, 'application/msword');
    onSaveFile('omnix-document.doc', 'document', html);
  };

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              OMNIX Creative Studio
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Vector graphics, vision editing, speech synthesis, transcription, video storyboards, and executive documents.
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#0b0d16]/85 backdrop-blur-md p-1">
            {[
              { id: 'image' as const, label: 'Image Studio', icon: ImageIcon },
              { id: 'video' as const, label: 'Video Studio', icon: Film },
              { id: 'audio' as const, label: 'Audio Studio', icon: Music },
              { id: 'document' as const, label: 'Document Studio', icon: FileText },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  tab === id
                    ? 'bg-white dark:bg-[#8b5cf6] text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        {errorMsg && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg('')}
              aria-label="Dismiss error"
              className="shrink-0 text-rose-400 hover:text-rose-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* IMAGE STUDIO */}
        {tab === 'image' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-5 space-y-4">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Vector Logo, Illustration & Thumbnail Forge
              </h2>
              <div className="flex flex-wrap gap-2">
                {(['logo', 'illustration', 'thumbnail', 'concept'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSvgCategory(cat)}
                    className={`rounded-lg px-3 py-1 text-xs font-medium capitalize ${
                      svgCategory === cat
                        ? 'bg-[#8B5CFF] text-white'
                        : 'border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
                <select
                  aria-label="SVG Aspect Ratio"
                  value={svgRatio}
                  onChange={(e) => setSvgRatio(e.target.value as '1:1' | '16:9' | '4:3')}
                  className="ms-auto rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#05060b]/85 px-2 py-1 text-xs"
                >
                  <option value="1:1">1:1 Square</option>
                  <option value="16:9">16:9 Thumbnail</option>
                  <option value="4:3">4:3 Illustration</option>
                </select>
              </div>
              <textarea
                dir="auto"
                value={svgPrompt}
                onChange={(e) => setSvgPrompt(e.target.value)}
                rows={3}
                placeholder="Describe a geometric brand logo, product illustration, or YouTube thumbnail concept..."
                className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#050508] p-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#4d7cff]"
              />
              <button
                type="button"
                onClick={handleGenerateSvg}
                disabled={isGenSvg || !svgPrompt.trim()}
                className="inline-flex items-center gap-2 rounded-xl bg-[#8B5CFF] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40"
              >
                <Wand2 className="h-4 w-4" />
                <span>{isGenSvg ? 'Synthesizing Vector...' : 'Generate SVG Graphic'}</span>
              </button>

              {svgResult && (
                <div className="space-y-3 border-t border-slate-200 dark:border-white/10 pt-4">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm">{svgResult.title}</span>
                    {svgResult.svgCode.includes('<svg') && (
                      <button
                        type="button"
                        onClick={() => {
                          downloadFile(`${svgCategory}.svg`, svgResult.svgCode, 'image/svg+xml');
                          onSaveFile(`${svgCategory}-${Date.now()}.svg`, 'image', svgResult.svgCode);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#0284c7] dark:text-[#49BFFF]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download SVG
                      </button>
                    )}
                  </div>
                  <div className="flex items-center justify-center rounded-xl border border-slate-200 dark:border-white/10 bg-[#05060b] p-4">
                    {svgResult.svgCode.includes('<svg') ? (
                      <img
                        src={`data:image/svg+xml;utf8,${encodeURIComponent(svgResult.svgCode)}`}
                        alt={svgResult.title}
                        className="max-h-60 w-auto"
                      />
                    ) : (
                      <span className="text-xs text-slate-400">
                        Vector markup could not be rendered cleanly. Try a simpler geometric prompt.
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{svgResult.rationale}</p>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-5 space-y-4">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Image Inspector & Background Removal Canvas
              </h2>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-white/20 p-4 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-[#49BFFF]">
                <Upload className="h-4 w-4" />
                <span>Upload PNG/JPG Image to Edit or Analyze</span>
                <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
              </label>

              {uploadedImg && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <img
                      src={uploadedImg.url}
                      alt={uploadedImg.name}
                      referrerPolicy="no-referrer"
                      className="max-h-40 w-full rounded-lg border border-slate-200 dark:border-white/10 object-contain bg-slate-100 dark:bg-black/40"
                    />
                    <div className="relative flex max-h-40 min-h-[120px] items-center justify-center rounded-lg border border-slate-200 dark:border-white/10 bg-[radial-gradient(#334155_1px,transparent_1px)] [background-size:10px_10px] overflow-hidden">
                      <canvas
                        ref={canvasRef}
                        className={`max-h-40 w-full object-contain ${hasProcessedCanvas ? '' : 'hidden'}`}
                      />
                      {!hasProcessedCanvas && (
                        <span className="px-3 text-center text-[11px] text-slate-400">
                          Click &quot;Remove Light Background&quot; to preview transparency
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="text-xs text-slate-500">
                      Threshold: {bgThreshold}
                      <input
                        type="range"
                        min={160}
                        max={250}
                        value={bgThreshold}
                        onChange={(e) => setBgThreshold(Number(e.target.value))}
                        className="ms-2 align-middle"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={handleRemoveLightBg}
                      className="rounded-lg bg-[#4d7cff] hover:bg-[#3f6ef0] px-3 py-1.5 text-xs font-semibold text-white transition-colors"
                    >
                      Remove Light Background
                    </button>
                    {hasProcessedCanvas && (
                      <button
                        type="button"
                        onClick={handleDownloadProcessedPng}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/15 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-white/10"
                      >
                        <Save className="h-3.5 w-3.5" />
                        <span>Save PNG</span>
                      </button>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      dir="auto"
                      value={visionPrompt}
                      onChange={(e) => setVisionPrompt(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleAnalyzeImage();
                        }
                      }}
                      aria-label="Vision Analysis Prompt"
                      className="flex-1 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#050508] px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleAnalyzeImage}
                      disabled={isAnalyzingImg}
                      className="rounded-lg bg-[#8B5CFF] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                    >
                      {isAnalyzingImg ? 'Analyzing...' : 'Analyze'}
                    </button>
                  </div>
                  {visionResult && (
                    <div className="rounded-xl border border-slate-200 dark:border-white/10 p-3 text-xs">
                      <MarkdownView content={visionResult} />
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <strong>Photorealistic Raster Generation Notice:</strong> Paid-tier image models (Nano Banana / Flash Image) require a billing-enabled Gemini API key in AI Studio Settings &gt; Secrets. Vector SVG synthesis &amp; Vision editing above run live now.
                </div>
              </div>
            </div>
          </div>
        )}

        {/* VIDEO STUDIO */}
        {tab === 'video' && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-5 space-y-4">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Script, Storyboard & SRT Caption Generator
              </h2>
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  type="text"
                  dir="auto"
                  value={videoTopic}
                  onChange={(e) => setVideoTopic(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && videoTopic.trim()) {
                      e.preventDefault();
                      void handleGenerateStoryboard();
                    }
                  }}
                  aria-label="Video Topic"
                  placeholder="Describe your video concept, product demo, or documentary scene..."
                  className="flex-1 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#050508] px-4 py-2.5 text-sm"
                />
                <button
                  type="button"
                  onClick={handleGenerateStoryboard}
                  disabled={isGenVideo || !videoTopic.trim()}
                  className="rounded-xl bg-[#8B5CFF] px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-40 whitespace-nowrap"
                >
                  {isGenVideo ? 'Directing Scenes...' : 'Generate Script & Storyboard'}
                </button>
              </div>

              <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <strong>Video Rendering Connection Requirement:</strong> Direct MP4 video rendering via <code className="font-mono">gemini-omni-1.2-flash</code> requires a paid billing-enabled API key in AI Studio Settings &gt; Secrets. Script direction, scene storyboarding, and timed SRT subtitles above are active.
                </div>
              </div>
            </div>

            {storyboard && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <div className="lg:col-span-2 space-y-3">
                  {(storyboard.sections || []).map((scene, i) => (
                    <div
                      key={i}
                      className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-4"
                    >
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span className="font-mono">Scene {String(i + 1).padStart(2, '0')}</span>
                        {scene.meta && <span className="font-mono">{scene.meta}</span>}
                      </div>
                      <h3 className="mt-1 font-display text-sm font-semibold text-slate-900 dark:text-white">
                        {scene.heading}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                        {scene.body}
                      </p>
                    </div>
                  ))}
                </div>
                <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-semibold">SRT Captions</h3>
                    {storyboard.srtCaptions && (
                      <button
                        type="button"
                        onClick={() => downloadFile('captions.srt', storyboard.srtCaptions || '', 'text/plain')}
                        className="text-xs font-medium text-[#0284c7] dark:text-[#49BFFF]"
                      >
                        Download .srt
                      </button>
                    )}
                  </div>
                  <pre className="max-h-80 overflow-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] text-slate-200">
                    {storyboard.srtCaptions || 'No captions generated.'}
                  </pre>
                </div>
              </div>
            )}
          </div>
        )}

        {/* AUDIO STUDIO */}
        {tab === 'audio' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Neural Text-to-Speech Studio
                </h2>
                <label className="inline-flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={ttsMulti}
                    onChange={(e) => setTtsMulti(e.target.checked)}
                  />
                  Dual-Speaker Dialogue
                </label>
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Voice Actor"
                  value={ttsVoice}
                  onChange={(e) => setTtsVoice(e.target.value)}
                  className="rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#050508] px-3 py-1.5 text-xs"
                >
                  {['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'].map((v) => (
                    <option key={v} value={v}>
                      Voice: {v}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                value={ttsText}
                onChange={(e) => setTtsText(e.target.value)}
                rows={3}
                placeholder="Enter script or narration to synthesize..."
                className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#050508] p-3 text-sm"
              />
              {ttsMulti && (
                <textarea
                  value={ttsSecondText}
                  onChange={(e) => setTtsSecondText(e.target.value)}
                  rows={2}
                  placeholder="Second speaker dialogue line..."
                  className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#050508] p-3 text-sm"
                />
              )}
              <button
                type="button"
                onClick={handleGenerateTts}
                disabled={isGenTts || !ttsText.trim()}
                className="inline-flex items-center gap-2 rounded-xl bg-[#8B5CFF] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40"
              >
                <Volume2 className="h-4 w-4" />
                <span>{isGenTts ? 'Synthesizing WAV...' : 'Generate Speech'}</span>
              </button>

              {ttsAudioUrl && (
                <div className="space-y-2 border-t border-slate-200 dark:border-white/10 pt-3">
                  <audio controls src={ttsAudioUrl} className="w-full" />
                  <a
                    href={ttsAudioUrl}
                    download="omnix-speech.wav"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#0284c7] dark:text-[#49BFFF]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download WAV
                  </a>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-5 space-y-4">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Speech-to-Text & Audio Analysis
              </h2>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleMicTranscribe}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold ${
                    isRecAudio
                      ? 'bg-rose-600 text-white'
                      : 'bg-[#4d7cff] hover:bg-[#3f6ef0] text-white'
                  }`}
                >
                  {isRecAudio ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  <span>{isRecAudio ? 'Stop & Transcribe' : 'Record Voice'}</span>
                </button>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 dark:border-white/15 px-4 py-2 text-xs font-medium hover:bg-slate-100 dark:hover:bg-white/10">
                  <Upload className="h-4 w-4" />
                  <span>Upload Audio File</span>
                  <input type="file" accept="audio/*" onChange={handleAudioFileTranscribe} className="hidden" />
                </label>
              </div>
              {transcript && (
                <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#050508] p-3.5 text-sm">
                  <MarkdownView content={transcript} />
                </div>
              )}

              <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <strong>Music Generation Connection Requirement:</strong> Lyria music models (<code className="font-mono">lyria-3-clip-preview</code>) require a paid billing-enabled API key in AI Studio Settings &gt; Secrets. TTS and Transcription run live now.
                </div>
              </div>
            </div>
          </div>
        )}

        {/* DOCUMENT STUDIO */}
        {tab === 'document' && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-5 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'report', label: 'Executive Report / PDF' },
                    { id: 'word', label: 'Word Document (.doc)' },
                    { id: 'presentation', label: 'Presentation Deck' },
                    { id: 'spreadsheet', label: 'Spreadsheet (.csv)' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setDocType(item.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                      docType === item.id
                        ? 'bg-[#8B5CFF] text-white'
                        : 'border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  type="text"
                  dir="auto"
                  value={docTopic}
                  onChange={(e) => setDocTopic(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && docTopic.trim()) {
                      e.preventDefault();
                      void handleGenerateDocument();
                    }
                  }}
                  aria-label="Document Topic"
                  placeholder="Topic or brief (e.g., 'Q4 SaaS Financial Model with ARR & Churn' or 'AI Governance Board Deck')..."
                  className="flex-1 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#050508] px-4 py-2.5 text-sm"
                />
                <button
                  type="button"
                  onClick={handleGenerateDocument}
                  disabled={isGenDoc || !docTopic.trim()}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#8B5CFF] px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-40 whitespace-nowrap"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  <span>{isGenDoc ? 'Drafting...' : 'Generate Document'}</span>
                </button>
              </div>
            </div>

            {docResult && (
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080D1B] p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-3">
                  <div>
                    <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                      {docResult.title}
                    </h2>
                    {docResult.subtitle && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">{docResult.subtitle}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {docResult.columns && docResult.columns.length > 0 && (
                      <button
                        type="button"
                        onClick={exportCsv}
                        className="rounded-lg border border-slate-200 dark:border-white/15 px-3 py-1.5 text-xs font-medium"
                      >
                        Export CSV
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={exportWordDoc}
                      className="rounded-lg border border-slate-200 dark:border-white/15 px-3 py-1.5 text-xs font-medium"
                    >
                      Download Word (.doc)
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="rounded-lg bg-[#4d7cff] hover:bg-[#3f6ef0] px-3 py-1.5 text-xs font-semibold text-white transition-colors"
                    >
                      Print / Save PDF
                    </button>
                  </div>
                </div>

                {docResult.columns && docResult.columns.length > 0 && docResult.rows && (
                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="bg-slate-100 dark:bg-white/5">
                          {docResult.columns.map((col, idx) => (
                            <th key={idx} className="px-3 py-2 font-semibold">
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {docResult.rows.map((row, rIdx) => (
                          <tr key={rIdx} className="border-t border-slate-200 dark:border-white/5">
                            {row.map((cell, cIdx) => (
                              <td key={cIdx} className="px-3 py-2 tabular-nums">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="space-y-4">
                  {(docResult.sections || []).map((sec, i) => (
                    <div key={i} className="rounded-xl border border-slate-200 dark:border-white/10 p-4">
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        {sec.heading}
                      </h3>
                      <div className="mt-2">
                        <MarkdownView content={sec.body} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
