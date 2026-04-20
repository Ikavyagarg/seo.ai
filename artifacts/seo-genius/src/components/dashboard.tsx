import React, { useState, useRef, useEffect, useCallback } from "react";
import { GenerateRequestTone } from "@workspace/api-zod";
import { useToast } from "@/hooks/use-toast";
import {
  Copy, Loader2, Zap, Check, X, ClipboardCheck,
  FileText, Download, AlertTriangle, Brain,
  Plus, Clock, ChevronDown, ChevronUp, BarChart3
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";

// ─── Constants ────────────────────────────────────────────────────────────
const SEO_PUNS = [
  "Optimizing meta tags... don't 404 on me now.",
  "Teaching the AI about 'Information Gain'...",
  "Avoiding keyword stuffing like a bad buffet...",
  "Building backlinks to your heart...",
  "Calculating E-E-A-T signals...",
  "Engineering the Golden Paragraph...",
  "Structuring schema markup for AI Overviews...",
  "Analyzing 2026 SERP volatility... buckle up.",
  "Eliminating fluff with surgical precision...",
  "Earning AI Overview citations...",
];

const DENSITY_WARN = 1.5;
const HISTORY_KEY = "seo-genius-history";

// ─── Types ────────────────────────────────────────────────────────────────
interface HistoryItem {
  id: string;
  keyword: string;
  tone: string;
  timestamp: number;
  wordCount: number;
  html: string;
}

interface SeoScore {
  inTitle: boolean;
  inFirst100: boolean;
  inH2: boolean;
  densityInRange: boolean;
  actualDensity: number;
  hasTable: boolean;
  hasList: boolean;
  score: number;
}

// ─── Helpers ─────────────────────────────────────────────────────────────
function loadHistory(): HistoryItem[] {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]"); } catch { return []; }
}

function saveToHistory(item: HistoryItem) {
  const existing = loadHistory();
  localStorage.setItem(HISTORY_KEY, JSON.stringify([item, ...existing].slice(0, 10)));
}

function relativeTime(ts: number): string {
  const diff = Date.now() - ts;
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function calcSeoScore(html: string, keyword: string, targetDensity: number): SeoScore {
  const kw = keyword.toLowerCase();
  const titleMatch = /<h1[^>]*>(.*?)<\/h1>/i.exec(html);
  const inTitle = titleMatch ? titleMatch[1].toLowerCase().includes(kw) : false;
  const plainText = html.replace(/<[^>]+>/g, " ");
  const words = plainText.trim().split(/\s+/).filter(Boolean);
  const inFirst100 = words.slice(0, 100).join(" ").toLowerCase().includes(kw);
  const h2Matches = [...html.matchAll(/<h2[^>]*>(.*?)<\/h2>/gi)];
  const inH2 = h2Matches.some((m) => m[1].toLowerCase().includes(kw));
  const kwCount = words.filter((w) => w.toLowerCase().includes(kw)).length;
  const actualDensity = words.length > 0 ? parseFloat(((kwCount / words.length) * 100).toFixed(2)) : 0;
  const densityInRange = Math.abs(actualDensity - targetDensity) <= 0.8;
  const hasTable = /<table/i.test(html);
  const hasList = /<ul|<ol/i.test(html);
  const score = Math.round(([inTitle, inFirst100, inH2, densityInRange, hasTable, hasList].filter(Boolean).length / 6) * 100);
  return { inTitle, inFirst100, inH2, densityInRange, actualDensity, hasTable, hasList, score };
}

// ─── Colors ───────────────────────────────────────────────────────────────
const C = {
  bg: "#0d0f14",
  sidebar: "#111318",
  sidebarBorder: "rgba(255,255,255,0.06)",
  surface: "rgba(255,255,255,0.04)",
  surfaceBorder: "rgba(255,255,255,0.08)",
  emerald: "#10b981",
  emeraldDim: "rgba(16,185,129,0.15)",
  emeraldBorder: "rgba(16,185,129,0.25)",
  emeraldGlow: "0 0 32px rgba(16,185,129,0.45), 0 4px 20px rgba(5,150,105,0.3)",
  text: "#e2e8f0",
  muted: "#64748b",
  dimmed: "#94a3b8",
  red: "#f87171",
  redDim: "rgba(248,113,113,0.08)",
  redBorder: "rgba(248,113,113,0.22)",
};

// ─── Component ────────────────────────────────────────────────────────────
export default function Dashboard() {
  // Inputs
  const [targetKeyword, setTargetKeyword] = useState("");
  const [secondaryKeywords, setSecondaryKeywords] = useState("");
  const [tone, setTone] = useState<GenerateRequestTone>("Professional");
  const [primaryDensity, setPrimaryDensity] = useState(1.5);
  const [secondaryDensity, setSecondaryDensity] = useState(1.3);
  const [contentBrief, setContentBrief] = useState("");
  const [competitorUrl, setCompetitorUrl] = useState("");
  const [targetWordCount, setTargetWordCount] = useState(800);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  // Output
  const [generatedHtml, setGeneratedHtml] = useState<string | null>(null);
  const [wordCount, setWordCount] = useState(0);
  const [streamedWords, setStreamedWords] = useState(0);
  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [seoScore, setSeoScore] = useState<SeoScore | null>(null);
  const [copied, setCopied] = useState(false);

  // UI
  const [punIndex, setPunIndex] = useState(0);
  const [history, setHistory] = useState<HistoryItem[]>(loadHistory);
  const abortRef = useRef<AbortController | null>(null);
  const { toast } = useToast();

  // Pun cycling during generation
  useEffect(() => {
    if (!isGenerating) return;
    const id = setInterval(() => setPunIndex((i) => (i + 1) % SEO_PUNS.length), 2800);
    return () => clearInterval(id);
  }, [isGenerating]);

  // Update progress from streamed words
  useEffect(() => {
    if (!isGenerating) return;
    const pct = targetWordCount > 0 ? Math.min((streamedWords / targetWordCount) * 100, 93) : 0;
    setProgress(pct);
  }, [streamedWords, targetWordCount, isGenerating]);

  const handleGenerate = useCallback(async () => {
    if (!targetKeyword.trim()) {
      toast({ title: "Missing keyword", description: "Target keyword is required.", variant: "destructive" });
      return;
    }

    // Cancel any in-flight request
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsGenerating(true);
    setGeneratedHtml(null);
    setSeoScore(null);
    setStreamedWords(0);
    setProgress(0);
    setPunIndex(0);

    try {
      const response = await fetch("/api/generate-stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          targetKeyword,
          secondaryKeywords: secondaryKeywords || undefined,
          tone,
          primaryDensity,
          secondaryDensity,
          contentBrief: contentBrief || undefined,
          competitorUrl: competitorUrl || undefined,
          targetWordCount,
        }),
      });

      if (!response.ok || !response.body) {
        throw new Error(`Server error: ${response.status}`);
      }

      const reader = (response.body as ReadableStream<Uint8Array>).getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data: ")) continue;
          try {
            const event = JSON.parse(trimmed.slice(6));
            if (event.error) {
              toast({ title: "Generation Failed", description: event.error, variant: "destructive" });
              setIsGenerating(false);
              return;
            }
            if (event.done) {
              const html = event.fullContent as string;
              setGeneratedHtml(html);
              setWordCount(event.wordCount);
              setStreamedWords(event.wordCount);
              setProgress(100);
              setSeoScore(calcSeoScore(html, targetKeyword, primaryDensity));
              const item: HistoryItem = {
                id: Date.now().toString(),
                keyword: targetKeyword,
                tone,
                timestamp: Date.now(),
                wordCount: event.wordCount,
                html,
              };
              saveToHistory(item);
              setHistory(loadHistory());
              setIsGenerating(false);
              toast({ title: "Article ready", description: `${event.wordCount} words generated.` });
            } else {
              setStreamedWords(event.wordCount ?? 0);
            }
          } catch {
            // skip malformed events
          }
        }
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") return;
      toast({ title: "Generation Failed", description: String(err), variant: "destructive" });
      setIsGenerating(false);
    }
  }, [targetKeyword, secondaryKeywords, tone, primaryDensity, secondaryDensity, contentBrief, competitorUrl, targetWordCount, toast]);

  const handleNewArticle = () => {
    abortRef.current?.abort();
    setGeneratedHtml(null);
    setSeoScore(null);
    setWordCount(0);
    setStreamedWords(0);
    setProgress(0);
    setIsGenerating(false);
    setTargetKeyword("");
    setSecondaryKeywords("");
    setContentBrief("");
    setCompetitorUrl("");
  };

  const handleRestoreHistory = (item: HistoryItem) => {
    setGeneratedHtml(item.html);
    setWordCount(item.wordCount);
    setTargetKeyword(item.keyword);
    setTone(item.tone as GenerateRequestTone);
    setSeoScore(calcSeoScore(item.html, item.keyword, primaryDensity));
    setIsGenerating(false);
  };

  const handleCopy = () => {
    if (!generatedHtml) return;
    navigator.clipboard.writeText(generatedHtml);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadDocx = () => {
    if (!generatedHtml) return;
    const slug = targetKeyword.replace(/\s+/g, "-").toLowerCase() || "article";
    const doc = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
<head><meta charset="UTF-8">
<style>
  body { font-family: Calibri, sans-serif; font-size: 11pt; line-height: 1.7; margin: 2cm; color: #111; }
  h1 { font-size: 22pt; color: #059669; } h2 { font-size: 16pt; color: #065f46; margin-top: 1.5em; }
  h3 { font-size: 13pt; color: #064e3b; } p { margin-bottom: 0.8em; }
  table { border-collapse: collapse; width: 100%; margin: 1em 0; }
  th { background: #059669; color: #fff; padding: 8px 12px; text-align: left; }
  td { border: 1px solid #ccc; padding: 8px 12px; }
  ul, ol { margin-left: 1.5em; margin-bottom: 0.8em; }
  .key-takeaways { background: #f0fdf4; border: 1px solid #bbf7d0; border-left: 4px solid #10b981; padding: 1em 1.2em; margin-bottom: 1.5em; border-radius: 6px; }
  .key-takeaways h3 { color: #065f46; font-size: 13pt; margin: 0 0 0.5em; }
</style></head>
<body>${generatedHtml}</body></html>`;
    const blob = new Blob(["\ufeff", doc], { type: "application/msword" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${slug}.doc`;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a); URL.revokeObjectURL(url);
  };

  const handleDownloadPdf = () => {
    if (!generatedHtml) return;
    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${targetKeyword}</title>
<style>
  body { font-family: Georgia, serif; font-size: 12pt; line-height: 1.7; padding: 2cm; color: #111; }
  h1 { font-size: 22pt; color: #059669; } h2 { font-size: 16pt; color: #065f46; margin-top: 1.4em; border-bottom: 1px solid #e2e8f0; padding-bottom: 0.3em; }
  h3 { font-size: 13pt; color: #064e3b; } p { margin-bottom: 0.8em; }
  table { border-collapse: collapse; width: 100%; margin: 1em 0; page-break-inside: avoid; }
  th { background: #059669; color: #fff; padding: 8px 12px; text-align: left; }
  td { border: 1px solid #ccc; padding: 8px 12px; }
  ul, ol { margin-left: 1.5em; margin-bottom: 0.8em; }
  .key-takeaways { background: #f0fdf4; border: 1px solid #bbf7d0; border-left: 4px solid #10b981; padding: 1em 1.2em; margin-bottom: 1.5em; border-radius: 6px; }
  .key-takeaways h3 { color: #065f46; margin: 0 0 0.5em; }
  @media print { body { padding: 1cm; } h1,h2,h3 { page-break-after: avoid; } }
</style></head><body>${generatedHtml}</body></html>`;
    const win = window.open("", "_blank");
    if (win) { win.document.write(html); win.document.close(); win.focus(); setTimeout(() => win.print(), 600); }
  };

  const hasContent = !!generatedHtml;
  const primaryWarn = primaryDensity > DENSITY_WARN;
  const secondaryWarn = secondaryDensity > DENSITY_WARN;

  return (
    <div className="flex h-screen overflow-hidden" style={{ background: C.bg, color: C.text }}>

      {/* ─── Left Sidebar ─────────────────────────────────────────── */}
      <aside
        className="w-[270px] flex-shrink-0 flex flex-col h-full overflow-hidden"
        style={{ background: C.sidebar, borderRight: `1px solid ${C.sidebarBorder}` }}
      >
        {/* Brand */}
        <div className="p-4 flex-shrink-0" style={{ borderBottom: `1px solid ${C.sidebarBorder}` }}>
          <div className="flex items-center gap-2.5 mb-3">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
              style={{ background: "linear-gradient(135deg, #059669, #10b981)", boxShadow: "0 0 14px rgba(16,185,129,0.4)" }}
            >
              <Zap className="w-4 h-4 text-white" />
            </div>
            <div>
              <div className="font-bold text-sm text-white leading-none">SEO-Genius</div>
              <div className="text-[9px] font-medium tracking-widest uppercase mt-0.5" style={{ color: C.emerald }}>2026 Intelligence Protocol</div>
            </div>
          </div>
          <button
            onClick={handleNewArticle}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-150"
            style={{ background: C.emeraldDim, border: `1px solid ${C.emeraldBorder}`, color: C.emerald }}
          >
            <Plus className="w-3.5 h-3.5" />
            New Article
          </button>
        </div>

        {/* History */}
        <div className="flex-shrink-0 px-3 pt-3 pb-1">
          <div className="flex items-center gap-1.5 mb-2">
            <Clock className="w-3 h-3" style={{ color: C.muted }} />
            <span className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: C.muted }}>Recent Articles</span>
          </div>
          {history.length === 0 ? (
            <p className="text-[11px] px-1 py-2" style={{ color: C.muted }}>No articles generated yet.</p>
          ) : (
            <div className="space-y-1">
              {history.slice(0, 5).map((item) => (
                <button
                  key={item.id}
                  onClick={() => handleRestoreHistory(item)}
                  className="w-full text-left px-2.5 py-2 rounded-lg transition-all duration-150 hover:bg-white/5 group"
                >
                  <div className="text-[12px] font-medium truncate text-white/80 group-hover:text-white">{item.keyword}</div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-[10px]" style={{ color: C.muted }}>{relativeTime(item.timestamp)}</span>
                    <span className="text-[10px]" style={{ color: C.muted }}>·</span>
                    <span className="text-[10px]" style={{ color: C.muted }}>{item.wordCount.toLocaleString()} words</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <Separator style={{ background: C.sidebarBorder }} />

        {/* Settings */}
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
          <div className="flex items-center gap-1.5">
            <Brain className="w-3 h-3" style={{ color: C.emerald }} />
            <span className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: C.muted }}>Settings</span>
          </div>

          {/* Primary Keyword */}
          <div className="space-y-1.5">
            <Label className="text-xs" style={{ color: C.dimmed }}>Target Keyword *</Label>
            <Input
              placeholder="e.g. best electric scooter"
              value={targetKeyword}
              onChange={(e) => setTargetKeyword(e.target.value)}
              data-testid="input-target-keyword"
              onKeyDown={(e) => e.key === "Enter" && handleGenerate()}
              className="h-8 text-sm bg-white/5 border-white/10 text-white placeholder:text-slate-600 focus:border-emerald-500/50"
            />
          </div>

          {/* Secondary Keywords */}
          <div className="space-y-1.5">
            <Label className="text-xs" style={{ color: C.dimmed }}>Secondary Keywords</Label>
            <Textarea
              placeholder="comma-separated related terms..."
              value={secondaryKeywords}
              onChange={(e) => setSecondaryKeywords(e.target.value)}
              className="resize-none h-16 text-xs bg-white/5 border-white/10 text-white placeholder:text-slate-600 focus:border-emerald-500/50"
              data-testid="input-secondary-keywords"
            />
          </div>

          {/* Tone */}
          <div className="space-y-1.5">
            <Label className="text-xs" style={{ color: C.dimmed }}>Tone</Label>
            <Select value={tone} onValueChange={(v) => setTone(v as GenerateRequestTone)}>
              <SelectTrigger data-testid="select-tone" className="h-8 text-sm bg-white/5 border-white/10 text-white focus:border-emerald-500/50">
                <SelectValue />
              </SelectTrigger>
              <SelectContent style={{ background: "#161b22", borderColor: C.sidebarBorder }}>
                <SelectItem value="Professional">Professional</SelectItem>
                <SelectItem value="Conversational">Conversational</SelectItem>
                <SelectItem value="Data-Driven">Data-Driven</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Word Count Slider */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs" style={{ color: C.dimmed }}>Target Word Count</Label>
              <span className="text-sm font-bold tabular-nums" style={{ color: C.emerald }}>{targetWordCount.toLocaleString()}</span>
            </div>
            <Slider
              min={300} max={5000} step={100}
              value={[targetWordCount]}
              onValueChange={([v]) => setTargetWordCount(v)}
              data-testid="slider-word-count"
            />
            <div className="flex justify-between text-[10px]" style={{ color: C.muted }}>
              <span>300</span><span>Short · Long</span><span>5,000</span>
            </div>
          </div>

          {/* Advanced Settings Toggle */}
          <button
            onClick={() => setAdvancedOpen((o) => !o)}
            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-all"
            style={{ background: C.surface, border: `1px solid ${C.surfaceBorder}`, color: C.dimmed }}
          >
            <span className="font-medium">Advanced Settings</span>
            {advancedOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>

          {advancedOpen && (
            <div className="space-y-4">
              {/* Primary Density */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs" style={{ color: C.dimmed }}>Primary Density</Label>
                  <span className="text-xs font-bold" style={{ color: primaryWarn ? C.red : C.emerald }}>{primaryDensity.toFixed(1)}%</span>
                </div>
                <Slider min={0.5} max={5.0} step={0.1} value={[primaryDensity]} onValueChange={([v]) => setPrimaryDensity(v)} data-testid="slider-primary-density" />
                {primaryWarn && (
                  <div className="flex items-start gap-1.5 rounded-md p-2 text-[10px]" style={{ background: C.redDim, border: `1px solid ${C.redBorder}`, color: C.red }}>
                    <AlertTriangle className="w-3 h-3 mt-0.5 flex-shrink-0" />
                    Density above 1.5% may trigger Google's Keyword Stuffing penalty.
                  </div>
                )}
              </div>

              {/* Secondary Density */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs" style={{ color: C.dimmed }}>Secondary Density</Label>
                  <span className="text-xs font-bold" style={{ color: secondaryWarn ? C.red : C.emerald }}>{secondaryDensity.toFixed(1)}%</span>
                </div>
                <Slider min={0.5} max={5.0} step={0.1} value={[secondaryDensity]} onValueChange={([v]) => setSecondaryDensity(v)} data-testid="slider-secondary-density" />
                {secondaryWarn && (
                  <div className="flex items-start gap-1.5 rounded-md p-2 text-[10px]" style={{ background: C.redDim, border: `1px solid ${C.redBorder}`, color: C.red }}>
                    <AlertTriangle className="w-3 h-3 mt-0.5 flex-shrink-0" />
                    Density above 1.5% may trigger Google's Keyword Stuffing penalty.
                  </div>
                )}
              </div>

              {/* Content Brief */}
              <div className="space-y-1.5">
                <Label className="text-xs" style={{ color: C.dimmed }}>Content Brief & Pointers</Label>
                <Textarea
                  placeholder="Dump your ideas, specific pointers, unique data points, or Do's and Don'ts here..."
                  value={contentBrief}
                  onChange={(e) => setContentBrief(e.target.value)}
                  className="resize-none h-24 text-xs bg-white/5 border-white/10 text-white placeholder:text-slate-600 focus:border-emerald-500/50"
                  data-testid="input-content-brief"
                />
              </div>

              {/* Competitor URL */}
              <div className="space-y-1.5">
                <Label className="text-xs" style={{ color: C.dimmed }}>Competitor URL</Label>
                <Input
                  placeholder="https://competitor.com/article"
                  value={competitorUrl}
                  onChange={(e) => setCompetitorUrl(e.target.value)}
                  data-testid="input-competitor-url"
                  className="h-8 text-xs bg-white/5 border-white/10 text-white placeholder:text-slate-600 focus:border-emerald-500/50"
                />
              </div>
            </div>
          )}

          {/* Generate Button */}
          <div className="relative pt-1">
            {!isGenerating && (
              <div className="absolute inset-0 rounded-xl blur-xl opacity-50 pointer-events-none" style={{ background: "linear-gradient(135deg, #059669, #10b981)" }} />
            )}
            <button
              onClick={handleGenerate}
              disabled={isGenerating}
              data-testid="button-generate"
              className="relative z-10 w-full py-3 rounded-xl text-sm font-semibold text-white transition-all duration-300 disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              style={isGenerating ? { background: "#1f2937", border: "1px solid rgba(255,255,255,0.08)" } : { background: "linear-gradient(135deg, #059669, #10b981)", boxShadow: C.emeraldGlow }}
            >
              {isGenerating ? <><Loader2 className="w-4 h-4 animate-spin" />Generating...</> : "Generate Content"}
            </button>
          </div>

          {/* SEO Score */}
          {seoScore && (
            <div className="rounded-xl p-3 space-y-3" style={{ background: C.emeraldDim, border: `1px solid ${C.emeraldBorder}` }} data-testid="card-seo-score">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <BarChart3 className="w-3.5 h-3.5" style={{ color: C.emerald }} />
                  <span className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: C.muted }}>SEO Score</span>
                </div>
                <span className="text-xl font-black" style={{ color: seoScore.score >= 80 ? C.emerald : seoScore.score >= 50 ? "#fb923c" : C.red }}>{seoScore.score}%</span>
              </div>
              <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.08)" }}>
                <div className="h-full rounded-full transition-all duration-700" style={{ width: `${seoScore.score}%`, background: seoScore.score >= 80 ? "linear-gradient(90deg,#059669,#10b981)" : seoScore.score >= 50 ? "linear-gradient(90deg,#ea580c,#fb923c)" : "linear-gradient(90deg,#dc2626,#f87171)" }} />
              </div>
              <div className="space-y-1.5 text-[11px]">
                {[
                  { ok: seoScore.inTitle, label: "Keyword in H1" },
                  { ok: seoScore.inFirst100, label: "Keyword in first 100 words" },
                  { ok: seoScore.inH2, label: "Keyword in H2" },
                  { ok: seoScore.densityInRange, label: `Density: ${seoScore.actualDensity}% (target ${primaryDensity.toFixed(1)}%)` },
                  { ok: seoScore.hasTable, label: "Comparison table" },
                  { ok: seoScore.hasList, label: "List element" },
                ].map(({ ok, label }) => (
                  <div key={label} className="flex items-center gap-1.5">
                    {ok ? <Check className="w-3 h-3 flex-shrink-0" style={{ color: C.emerald }} /> : <X className="w-3 h-3 flex-shrink-0" style={{ color: C.red }} />}
                    <span style={{ color: ok ? C.dimmed : C.muted }}>{label}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer word count */}
        <div className="p-3 flex-shrink-0 text-center text-[11px] font-medium tabular-nums" style={{ borderTop: `1px solid ${C.sidebarBorder}`, color: C.muted }}>
          {wordCount > 0 ? `${wordCount.toLocaleString()} words` : "0 words"}
        </div>
      </aside>

      {/* ─── Main Content Area ────────────────────────────────────── */}
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        {/* Toolbar */}
        <header
          className="h-12 flex items-center justify-between px-5 flex-shrink-0"
          style={{ borderBottom: `1px solid ${C.sidebarBorder}`, background: "rgba(13,15,20,0.9)", backdropFilter: "blur(12px)" }}
        >
          <span className="text-[10px] font-semibold uppercase tracking-widest" style={{ color: C.muted }}>Content Preview</span>
          <div className="flex items-center gap-1.5">
            <button onClick={handleCopy} disabled={!hasContent || isGenerating} className="flex items-center gap-1.5 px-3 h-7 rounded-lg text-xs font-medium transition-all disabled:opacity-40 disabled:cursor-not-allowed hover:bg-white/8" style={{ border: `1px solid ${C.surfaceBorder}`, color: C.dimmed, background: C.surface }}>
              {copied ? <><ClipboardCheck className="w-3 h-3 text-emerald-400" />Copied!</> : <><Copy className="w-3 h-3" />Copy HTML</>}
            </button>
            <button onClick={handleDownloadDocx} disabled={!hasContent || isGenerating} data-testid="button-download-docx" className="flex items-center gap-1.5 px-3 h-7 rounded-lg text-xs font-medium transition-all disabled:opacity-40 disabled:cursor-not-allowed hover:bg-white/8" style={{ border: `1px solid ${C.surfaceBorder}`, color: C.dimmed, background: C.surface }}>
              <FileText className="w-3 h-3" />Download .DOCX
            </button>
            <button onClick={handleDownloadPdf} disabled={!hasContent || isGenerating} data-testid="button-download-pdf" className="flex items-center gap-1.5 px-3 h-7 rounded-lg text-xs font-medium transition-all disabled:opacity-40 disabled:cursor-not-allowed hover:bg-white/8" style={{ border: `1px solid ${C.surfaceBorder}`, color: C.dimmed, background: C.surface }}>
              <Download className="w-3 h-3" />Download .PDF
            </button>
          </div>
        </header>

        {/* Content body */}
        <main className="flex-1 overflow-y-auto">
          {isGenerating ? (
            /* ─── Progress View ─── */
            <div className="h-full flex flex-col items-center justify-center px-8 max-w-xl mx-auto">
              <div className="w-full space-y-6">
                {/* Animated icon */}
                <div className="flex justify-center">
                  <div className="relative">
                    <div className="w-16 h-16 rounded-2xl flex items-center justify-center" style={{ background: "linear-gradient(135deg, #059669, #10b981)", boxShadow: "0 0 40px rgba(16,185,129,0.4)" }}>
                      <Zap className="w-8 h-8 text-white" />
                    </div>
                    <div className="absolute inset-0 rounded-2xl animate-ping opacity-20" style={{ background: "linear-gradient(135deg, #059669, #10b981)" }} />
                  </div>
                </div>

                {/* Word count progress */}
                <div className="text-center">
                  <div className="text-3xl font-black tabular-nums" style={{ color: C.emerald }}>
                    {streamedWords.toLocaleString()}
                    <span className="text-lg font-medium ml-1" style={{ color: C.muted }}>/ {targetWordCount.toLocaleString()} words</span>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="space-y-2">
                  <div className="h-2 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.08)" }}>
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${progress}%`,
                        background: "linear-gradient(90deg, #059669, #10b981, #34d399)",
                        boxShadow: "0 0 8px rgba(16,185,129,0.6)",
                      }}
                    />
                  </div>
                  <div className="flex justify-between text-xs" style={{ color: C.muted }}>
                    <span>{Math.round(progress)}%</span>
                    <span>generating...</span>
                  </div>
                </div>

                {/* Cycling SEO pun */}
                <div className="text-center h-6">
                  <p className="text-sm italic transition-all duration-500" style={{ color: C.muted }}>
                    {SEO_PUNS[punIndex]}
                  </p>
                </div>

                {/* Skeleton preview */}
                <div className="space-y-3 pt-4 opacity-30">
                  <Skeleton className="h-8 w-4/5 mx-auto" style={{ background: "rgba(255,255,255,0.06)" }} />
                  <Skeleton className="h-3 w-full" style={{ background: "rgba(255,255,255,0.04)" }} />
                  <Skeleton className="h-3 w-full" style={{ background: "rgba(255,255,255,0.04)" }} />
                  <Skeleton className="h-3 w-3/4" style={{ background: "rgba(255,255,255,0.04)" }} />
                </div>
              </div>
            </div>
          ) : hasContent ? (
            /* ─── Article View ─── */
            <div className="max-w-3xl mx-auto px-8 py-12">
              <article
                className="prose prose-invert prose-emerald max-w-none prose-headings:font-bold prose-h1:text-3xl prose-p:leading-relaxed prose-table:text-sm"
                dangerouslySetInnerHTML={{ __html: generatedHtml! }}
              />
            </div>
          ) : (
            /* ─── Empty State ─── */
            <div className="h-full flex flex-col items-center justify-center text-center px-8">
              <div className="max-w-sm space-y-5">
                <div
                  className="w-20 h-20 rounded-2xl flex items-center justify-center mx-auto"
                  style={{ background: "linear-gradient(135deg, rgba(5,150,105,0.12), rgba(16,185,129,0.06))", border: `1px solid ${C.emeraldBorder}`, boxShadow: "0 0 50px rgba(16,185,129,0.08)" }}
                >
                  <Zap className="w-10 h-10" style={{ color: "rgba(16,185,129,0.5)" }} />
                </div>
                <div>
                  <h2 className="text-2xl font-bold text-white mb-2">Ready to rank?</h2>
                  <p className="text-sm leading-relaxed" style={{ color: C.muted }}>
                    Enter your target keyword in the sidebar, set your word count, and let SEO-Genius engineer a 2026-optimized article designed to earn AI Overview citations and first-page rankings.
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-3 pt-2">
                  {[
                    { label: "Information Gain", sub: "Unique insights above top-100" },
                    { label: "E-E-A-T Signals", sub: "Built-in trust architecture" },
                    { label: "AIO Citations", sub: "Structured for AI Overviews" },
                  ].map(({ label, sub }) => (
                    <div key={label} className="rounded-xl p-3 text-left" style={{ background: C.surface, border: `1px solid ${C.surfaceBorder}` }}>
                      <div className="text-[11px] font-semibold text-white mb-1">{label}</div>
                      <div className="text-[10px]" style={{ color: C.muted }}>{sub}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
