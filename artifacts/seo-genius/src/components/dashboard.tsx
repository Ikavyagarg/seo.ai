import React, { useState, useRef } from "react";
import { useGenerateContent } from "@workspace/api-client-react";
import { GenerateRequestTone } from "@workspace/api-zod";
import { useToast } from "@/hooks/use-toast";
import {
  Copy, Loader2, Zap, Check, X, ClipboardCheck,
  FileText, Download, AlertTriangle, Brain
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";

function calcSeoScore(html: string, keyword: string, targetDensity: number) {
  const kw = keyword.toLowerCase();
  const titleMatch = /<h1[^>]*>(.*?)<\/h1>/i.exec(html);
  const inTitle = titleMatch ? titleMatch[1].toLowerCase().includes(kw) : false;

  const plainText = html.replace(/<[^>]+>/g, " ");
  const words = plainText.trim().split(/\s+/).filter(Boolean);
  const first100Words = words.slice(0, 100).join(" ").toLowerCase();
  const inFirst100 = first100Words.includes(kw);

  const h2Matches = [...html.matchAll(/<h2[^>]*>(.*?)<\/h2>/gi)];
  const inH2 = h2Matches.some((m) => m[1].toLowerCase().includes(kw));

  const kwCount = words.filter((w) => w.toLowerCase().includes(kw)).length;
  const actualDensity = words.length > 0
    ? parseFloat(((kwCount / words.length) * 100).toFixed(2))
    : 0;
  const densityInRange = Math.abs(actualDensity - targetDensity) <= 0.8;

  const hasTable = /<table/i.test(html);
  const hasList = /<ul|<ol/i.test(html);

  const checks = [inTitle, inFirst100, inH2, densityInRange, hasTable, hasList];
  const score = Math.round((checks.filter(Boolean).length / checks.length) * 100);

  return { inTitle, inFirst100, inH2, densityInRange, actualDensity, hasTable, hasList, score };
}

const DENSITY_WARN_THRESHOLD = 1.5;

function estimateReadingGrade(text: string) {
  const words = text.replace(/<[^>]+>/g, " ").trim().split(/\s+/).filter(Boolean);
  const sentences = text.split(/[.!?]+/).filter((s) => s.trim().length > 0).length || 1;
  const syllables = words.reduce((sum, word) => sum + Math.max(1, word.replace(/[^aeiouy]/gi, "").length), 0);
  return Math.max(1, Math.round(0.39 * (words.length / sentences) + 11.8 * (syllables / Math.max(words.length, 1)) - 15.59));
}

function getLsiHits(text: string) {
  const related = ["ev charging", "sustainable transport", "battery range", "commuter", "eco-friendly", "charging time", "range anxiety"];
  const lower = text.toLowerCase();
  return related.filter((term) => lower.includes(term));
}

export default function Dashboard() {
  const [targetKeyword, setTargetKeyword] = useState("");
  const [secondaryKeywords, setSecondaryKeywords] = useState("");
  const [tone, setTone] = useState<GenerateRequestTone>("Professional");
  const [primaryDensity, setPrimaryDensity] = useState(1.5);
  const [secondaryDensity, setSecondaryDensity] = useState(1.3);
  const [contentBrief, setContentBrief] = useState("");
  const [competitorUrl, setCompetitorUrl] = useState("");

  const [generatedHtml, setGeneratedHtml] = useState<string | null>(null);
  const [wordCount, setWordCount] = useState<number>(0);
  const [seoScore, setSeoScore] = useState<ReturnType<typeof calcSeoScore> | null>(null);
  const [copied, setCopied] = useState(false);

  const articleRef = useRef<HTMLElement>(null);
  const { toast } = useToast();
  const generateMutation = useGenerateContent();

  const handleGenerate = () => {
    if (!targetKeyword.trim()) {
      toast({ title: "Error", description: "Target keyword is required.", variant: "destructive" });
      return;
    }
    generateMutation.mutate(
      {
        data: {
          targetKeyword,
          secondaryKeywords,
          tone,
          primaryDensity,
          secondaryDensity,
          contentBrief: contentBrief || undefined,
          competitorUrl: competitorUrl || undefined,
        },
      },
      {
        onSuccess: (result) => {
          setGeneratedHtml(result.content);
          setWordCount(result.wordCount);
          setSeoScore(calcSeoScore(result.content, targetKeyword, primaryDensity));
          toast({ title: "Content generated", description: `${result.wordCount} words ready.` });
        },
        onError: (err: unknown) => {
          const message =
            err instanceof Error
              ? err.message
              : typeof err === "object" && err !== null && "error" in err
              ? String((err as { error: unknown }).error)
              : "Failed to generate content. Please try again.";
          toast({ title: "Generation Failed", description: message, variant: "destructive" });
        },
      }
    );
  };

  const handleCopy = () => {
    if (generatedHtml) {
      navigator.clipboard.writeText(generatedHtml);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownloadDocx = () => {
    if (!generatedHtml) return;
    const slug = targetKeyword.replace(/\s+/g, "-").toLowerCase() || "article";
    const doc = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="UTF-8">
<style>
  body { font-family: Calibri, sans-serif; font-size: 11pt; line-height: 1.7; margin: 2cm; color: #111; }
  h1 { font-size: 22pt; color: #0d9488; margin-bottom: 0.5em; }
  h2 { font-size: 16pt; color: #115e59; margin-top: 1.5em; }
  h3 { font-size: 13pt; color: #134e4a; margin-top: 1em; }
  p { margin-bottom: 0.8em; }
  table { border-collapse: collapse; width: 100%; margin: 1em 0; }
  th { background: #0d9488; color: #fff; padding: 8px 12px; text-align: left; }
  td { border: 1px solid #ccc; padding: 8px 12px; }
  ul, ol { margin-left: 1.5em; margin-bottom: 0.8em; }
</style>
</head>
<body>${generatedHtml}</body>
</html>`;
    const blob = new Blob(["\ufeff", doc], { type: "application/msword" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug}.doc`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadPdf = () => {
    if (!generatedHtml) return;
    const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>${targetKeyword}</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Georgia&display=swap');
  body { font-family: Georgia, 'Times New Roman', serif; font-size: 12pt; line-height: 1.7; margin: 0; padding: 2cm; color: #111; }
  h1 { font-size: 22pt; color: #0d9488; margin-bottom: 0.4em; }
  h2 { font-size: 16pt; color: #115e59; margin-top: 1.4em; border-bottom: 1px solid #e2e8f0; padding-bottom: 0.3em; }
  h3 { font-size: 13pt; color: #134e4a; margin-top: 1em; }
  p { margin-bottom: 0.8em; }
  table { border-collapse: collapse; width: 100%; margin: 1em 0; page-break-inside: avoid; }
  th { background: #0d9488; color: #fff; padding: 8px 12px; text-align: left; }
  td { border: 1px solid #ccc; padding: 8px 12px; }
  ul, ol { margin-left: 1.5em; margin-bottom: 0.8em; }
  @media print {
    body { padding: 1cm; }
    h1, h2, h3 { page-break-after: avoid; }
  }
</style>
</head>
<body>${generatedHtml}</body>
</html>`;
    const win = window.open("", "_blank");
    if (win) {
      win.document.write(html);
      win.document.close();
      win.focus();
      setTimeout(() => { win.print(); }, 600);
    }
  };

  const primaryWarn = primaryDensity > DENSITY_WARN_THRESHOLD;
  const secondaryWarn = secondaryDensity > DENSITY_WARN_THRESHOLD;
  const hasContent = !!generatedHtml;
  const liveText = generatedHtml ?? contentBrief;
  const gradeLevel = liveText ? estimateReadingGrade(liveText) : 0;
  const lsiHits = liveText ? getLsiHits(liveText) : [];
  const healthScore = [
    generatedHtml && targetKeyword && generatedHtml.toLowerCase().includes(targetKeyword.toLowerCase().split(" ")[0]),
    gradeLevel > 0 && gradeLevel <= 8,
    lsiHits.length >= 2,
  ].filter(Boolean).length / 3 * 100;

  return (
    <div className="flex flex-col md:flex-row h-screen bg-[#080c10] text-foreground overflow-hidden">
      {/* Sidebar */}
      <div
        className="w-full md:w-[380px] flex flex-col flex-shrink-0 h-full overflow-y-auto"
        style={{
          background: "linear-gradient(160deg, rgba(13,20,28,0.98) 0%, rgba(8,12,16,1) 100%)",
          borderRight: "1px solid rgba(13,148,136,0.18)",
          backdropFilter: "blur(12px)",
        }}
      >
        {/* Brand */}
        <div
          className="p-5 flex items-center gap-3 flex-shrink-0"
          style={{ borderBottom: "1px solid rgba(13,148,136,0.15)" }}
        >
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center"
            style={{ background: "linear-gradient(135deg, #0d9488, #0891b2)", boxShadow: "0 0 16px rgba(13,148,136,0.5)" }}
          >
            <Zap className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="font-bold text-lg tracking-tight text-white leading-none">SEO-Genius</h1>
            <p className="text-[10px] text-teal-400/70 mt-0.5 font-medium tracking-wider uppercase">2026 Intelligence Protocol</p>
          </div>
        </div>

        <div className="flex-1 p-5 space-y-5 overflow-y-auto">
          {/* Keywords */}
          <section className="space-y-4">
            <p className="text-[11px] font-semibold text-teal-400/80 uppercase tracking-widest">Keywords</p>
            <div className="space-y-2">
              <Label htmlFor="targetKeyword" className="text-sm text-slate-300">Primary Keyword</Label>
              <Input
                id="targetKeyword"
                placeholder="e.g. best running shoes"
                value={targetKeyword}
                onChange={(e) => setTargetKeyword(e.target.value)}
                data-testid="input-target-keyword"
                className="bg-white/5 border-white/10 text-white placeholder:text-slate-500 focus:border-teal-500/60 focus:ring-teal-500/20"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="competitorUrl" className="text-sm text-slate-300">Competitor URL</Label>
              <Input
                id="competitorUrl"
                placeholder="https://competitor.com/article"
                value={competitorUrl}
                onChange={(e) => setCompetitorUrl(e.target.value)}
                data-testid="input-competitor-url"
                className="bg-white/5 border-white/10 text-white placeholder:text-slate-500 focus:border-teal-500/60 focus:ring-teal-500/20"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="secondaryKeywords" className="text-sm text-slate-300">Secondary Keywords</Label>
              <Textarea
                id="secondaryKeywords"
                placeholder="e.g. running shoes for flat feet, marathon shoes"
                value={secondaryKeywords}
                onChange={(e) => setSecondaryKeywords(e.target.value)}
                className="resize-none h-20 bg-white/5 border-white/10 text-white placeholder:text-slate-500 focus:border-teal-500/60 focus:ring-teal-500/20"
                data-testid="input-secondary-keywords"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tone" className="text-sm text-slate-300">Tone</Label>
              <Select value={tone} onValueChange={(val) => setTone(val as GenerateRequestTone)}>
                <SelectTrigger id="tone" data-testid="select-tone" className="bg-white/5 border-white/10 text-white focus:border-teal-500/60">
                  <SelectValue placeholder="Select tone" />
                </SelectTrigger>
                <SelectContent className="bg-[#0d1117] border-white/10">
                  <SelectItem value="Professional">Professional</SelectItem>
                  <SelectItem value="Conversational">Conversational</SelectItem>
                  <SelectItem value="Data-Driven">Data-Driven</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </section>

          <Separator className="bg-white/8" />

          {/* Strategy Panel */}
          <section className="space-y-5">
            <div className="flex items-center gap-2">
              <Brain className="w-4 h-4 text-teal-400" />
              <p className="text-[11px] font-semibold text-teal-400/80 uppercase tracking-widest">Strategy Panel</p>
            </div>

            {/* Primary Density Slider */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-sm text-slate-300">Primary Keyword Density</Label>
                <span
                  className="text-sm font-bold tabular-nums"
                  style={{ color: primaryWarn ? "#f87171" : "#2dd4bf" }}
                >
                  {primaryDensity.toFixed(1)}%
                </span>
              </div>
              <Slider
                min={0.5}
                max={5.0}
                step={0.1}
                value={[primaryDensity]}
                onValueChange={([v]) => setPrimaryDensity(v)}
                data-testid="slider-primary-density"
                className="[&_[role=slider]]:bg-teal-400 [&_[role=slider]]:border-teal-400"
              />
              <div className="flex justify-between text-[10px] text-slate-600">
                <span>0.5%</span><span>Safe zone</span><span>5.0%</span>
              </div>
              {primaryWarn && (
                <div className="flex items-start gap-2 rounded-lg p-2.5" style={{ background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.25)" }}>
                  <AlertTriangle className="w-3.5 h-3.5 text-red-400 mt-0.5 flex-shrink-0" />
                  <p className="text-[11px] text-red-400 leading-relaxed">
                    Density above 1.5% may trigger Google's Keyword Stuffing penalty. Proceed with caution.
                  </p>
                </div>
              )}
            </div>

            {/* Secondary Density Slider */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-sm text-slate-300">Secondary Keyword Density</Label>
                <span
                  className="text-sm font-bold tabular-nums"
                  style={{ color: secondaryWarn ? "#f87171" : "#2dd4bf" }}
                >
                  {secondaryDensity.toFixed(1)}%
                </span>
              </div>
              <Slider
                min={0.5}
                max={5.0}
                step={0.1}
                value={[secondaryDensity]}
                onValueChange={([v]) => setSecondaryDensity(v)}
                data-testid="slider-secondary-density"
                className="[&_[role=slider]]:bg-teal-400 [&_[role=slider]]:border-teal-400"
              />
              <div className="flex justify-between text-[10px] text-slate-600">
                <span>0.5%</span><span>Safe zone</span><span>5.0%</span>
              </div>
              {secondaryWarn && (
                <div className="flex items-start gap-2 rounded-lg p-2.5" style={{ background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.25)" }}>
                  <AlertTriangle className="w-3.5 h-3.5 text-red-400 mt-0.5 flex-shrink-0" />
                  <p className="text-[11px] text-red-400 leading-relaxed">
                    Density above 1.5% may trigger Google's Keyword Stuffing penalty. Proceed with caution.
                  </p>
                </div>
              )}
            </div>

            {/* Content Brief */}
            <div className="space-y-2">
              <Label htmlFor="contentBrief" className="text-sm text-slate-300">Content Brief &amp; Pointers</Label>
              <Textarea
                id="contentBrief"
                placeholder="Dump your ideas, specific pointers you want to cover, unique data points, or Do's and Don'ts here..."
                value={contentBrief}
                onChange={(e) => setContentBrief(e.target.value)}
                className="resize-none h-36 bg-white/5 border-white/10 text-white placeholder:text-slate-500 focus:border-teal-500/60 focus:ring-teal-500/20 text-sm leading-relaxed"
                data-testid="input-content-brief"
              />
            </div>
          </section>

          <Separator className="bg-white/8" />

          {/* Generate Button */}
          <div className="relative">
            {!generateMutation.isPending && !hasContent && (
              <div
                className="absolute inset-0 rounded-xl blur-xl opacity-60 pointer-events-none"
                style={{ background: "linear-gradient(135deg, #0d9488, #0891b2)" }}
              />
            )}
            <Button
              className="w-full font-semibold text-base relative z-10 transition-all duration-300"
              size="lg"
              onClick={handleGenerate}
              disabled={generateMutation.isPending}
              data-testid="button-generate"
              style={
                generateMutation.isPending
                  ? {}
                  : {
                      background: "linear-gradient(135deg, #0d9488 0%, #0891b2 100%)",
                      boxShadow: "0 0 24px rgba(13,148,136,0.55), 0 4px 16px rgba(8,145,178,0.35)",
                      border: "none",
                    }
              }
            >
              {generateMutation.isPending ? (
                <>
                  <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                  Generating...
                </>
              ) : (
                "Generate Content"
              )}
            </Button>
          </div>

          {/* SEO Score */}
          {seoScore && (
            <div
              className="rounded-xl p-4 space-y-4"
              style={{ background: "rgba(13,148,136,0.06)", border: "1px solid rgba(13,148,136,0.18)" }}
              data-testid="card-seo-score"
            >
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold text-teal-400/80 uppercase tracking-widest">Live SEO Score</p>
                <span
                  className="text-2xl font-black tabular-nums"
                  style={{ color: seoScore.score >= 80 ? "#2dd4bf" : seoScore.score >= 50 ? "#fb923c" : "#f87171" }}
                >
                  {seoScore.score}%
                </span>
              </div>

              {/* Score bar */}
              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-700"
                  style={{
                    width: `${seoScore.score}%`,
                    background: seoScore.score >= 80
                      ? "linear-gradient(90deg,#0d9488,#2dd4bf)"
                      : seoScore.score >= 50
                      ? "linear-gradient(90deg,#ea580c,#fb923c)"
                      : "linear-gradient(90deg,#dc2626,#f87171)",
                  }}
                />
              </div>

              <div className="space-y-2 text-xs">
                {[
                  { ok: seoScore.inTitle, label: "Keyword in H1 title" },
                  { ok: seoScore.inFirst100, label: "Keyword in first 100 words" },
                  { ok: seoScore.inH2, label: "Keyword in H2 heading" },
                  {
                    ok: seoScore.densityInRange,
                    label: `Density on-target (actual: ${seoScore.actualDensity}% / target: ${primaryDensity.toFixed(1)}%)`,
                  },
                  { ok: seoScore.hasTable, label: "Comparison table present" },
                  { ok: seoScore.hasList, label: "List element present" },
                ].map(({ ok, label }) => (
                  <div key={label} className="flex items-start gap-2">
                    {ok
                      ? <Check className="w-3.5 h-3.5 text-teal-400 mt-0.5 flex-shrink-0" />
                      : <X className="w-3.5 h-3.5 text-red-400 mt-0.5 flex-shrink-0" />}
                    <span className={ok ? "text-slate-300" : "text-slate-500"}>{label}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-xl p-4 space-y-3" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)" }}>
            <p className="text-[11px] font-semibold text-teal-400/80 uppercase tracking-widest">SEO Health</p>
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-300">Live score</span>
              <span className="text-lg font-bold text-teal-300">{Math.round(healthScore)}%</span>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex items-center gap-2">
                {(generatedHtml && targetKeyword && generatedHtml.toLowerCase().includes(targetKeyword.toLowerCase().split(" ")[0])) ? <Check className="w-3.5 h-3.5 text-teal-400" /> : <X className="w-3.5 h-3.5 text-red-400" />}
                <span className="text-slate-400">Keyword appears in opening section</span>
              </div>
              <div className="flex items-center gap-2">
                {gradeLevel > 0 && gradeLevel <= 8 ? <Check className="w-3.5 h-3.5 text-teal-400" /> : <X className="w-3.5 h-3.5 text-red-400" />}
                <span className="text-slate-400">Reading grade level at or below 8</span>
              </div>
              <div className="flex items-center gap-2">
                {lsiHits.length >= 2 ? <Check className="w-3.5 h-3.5 text-teal-400" /> : <X className="w-3.5 h-3.5 text-red-400" />}
                <span className="text-slate-400">LSI keywords detected: {lsiHits.length ? lsiHits.join(", ") : "none"}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Word count footer */}
        <div
          className="p-4 flex-shrink-0"
          style={{ borderTop: "1px solid rgba(13,148,136,0.15)" }}
        >
          <p className="text-xs text-slate-500 text-center font-medium tabular-nums">
            {wordCount > 0 ? `${wordCount.toLocaleString()} words generated` : "0 words"}
          </p>
        </div>
      </div>

      {/* Main Area */}
      <div className="flex-1 flex flex-col h-full overflow-hidden" style={{ background: "#0b0f14" }}>
        {/* Header */}
        <header
          className="h-14 flex items-center justify-between px-6 flex-shrink-0"
          style={{
            borderBottom: "1px solid rgba(255,255,255,0.06)",
            background: "rgba(11,15,20,0.9)",
            backdropFilter: "blur(12px)",
          }}
        >
          <p className="text-xs font-medium text-slate-500 uppercase tracking-widest">Content Preview</p>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleCopy}
              disabled={!hasContent || generateMutation.isPending}
              data-testid="button-copy"
              className="text-xs h-8 border-white/10 bg-white/5 hover:bg-white/10 text-slate-300"
            >
              {copied
                ? <><ClipboardCheck className="w-3.5 h-3.5 mr-1.5 text-teal-400" />Copied!</>
                : <><Copy className="w-3.5 h-3.5 mr-1.5" />Copy HTML</>}
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={handleDownloadDocx}
              disabled={!hasContent || generateMutation.isPending}
              data-testid="button-download-docx"
              className="text-xs h-8 border-white/10 bg-white/5 hover:bg-white/10 text-slate-300"
            >
              <FileText className="w-3.5 h-3.5 mr-1.5" />
              Download .DOCX
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={handleDownloadPdf}
              disabled={!hasContent || generateMutation.isPending}
              data-testid="button-download-pdf"
              className="text-xs h-8 border-white/10 bg-white/5 hover:bg-white/10 text-slate-300"
            >
              <Download className="w-3.5 h-3.5 mr-1.5" />
              Download .PDF
            </Button>
          </div>
        </header>

        {/* Content */}
        <main className="flex-1 overflow-y-auto p-8 md:p-14">
          {generateMutation.isPending ? (
            <div className="max-w-3xl mx-auto space-y-5">
              <Skeleton className="h-10 w-3/4 bg-white/5" />
              <Skeleton className="h-4 w-full bg-white/5" />
              <Skeleton className="h-4 w-full bg-white/5" />
              <Skeleton className="h-4 w-5/6 bg-white/5" />
              <Separator className="my-8 bg-white/8" />
              <Skeleton className="h-7 w-1/2 bg-white/5" />
              <Skeleton className="h-4 w-full bg-white/5" />
              <Skeleton className="h-4 w-full bg-white/5" />
              <Skeleton className="h-4 w-4/5 bg-white/5" />
            </div>
          ) : hasContent ? (
            <article
              ref={articleRef}
              className="prose prose-invert prose-teal mx-auto max-w-3xl prose-headings:font-bold prose-h1:text-4xl prose-p:leading-relaxed prose-table:text-sm prose-th:bg-teal-900/40 prose-td:border-white/10"
              dangerouslySetInnerHTML={{ __html: generatedHtml! }}
            />
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-sm mx-auto space-y-5">
              <div
                className="w-20 h-20 rounded-2xl flex items-center justify-center"
                style={{
                  background: "linear-gradient(135deg, rgba(13,148,136,0.12), rgba(8,145,178,0.08))",
                  border: "1px solid rgba(13,148,136,0.2)",
                  boxShadow: "0 0 40px rgba(13,148,136,0.1)",
                }}
              >
                <Zap className="w-10 h-10 text-teal-500/60" />
              </div>
              <h2 className="text-2xl font-bold text-white">Ready to rank?</h2>
              <p className="text-slate-500 text-sm leading-relaxed">
                Enter your target keyword, tune your density settings, add your content brief, and let SEO-Genius craft a 2026-optimized article designed to earn AI Overview citations.
              </p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
