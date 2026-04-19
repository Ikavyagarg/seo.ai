import React, { useState, useEffect } from "react";
import { useGenerateContent } from "@workspace/api-client-react";
import { GenerateRequestTone } from "@workspace/api-zod/src/generated/types/generateRequestTone";
import { useToast } from "@/hooks/use-toast";
import { Copy, Loader2, Zap, Check, X, ClipboardCheck } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";

function calcSeoScore(html: string, keyword: string) {
  const lower = html.toLowerCase();
  const kw = keyword.toLowerCase();
  const titleMatch = /<h1[^>]*>(.*?)<\/h1>/i.exec(html);
  const inTitle = titleMatch ? titleMatch[1].toLowerCase().includes(kw) : false;
  const plainText = html.replace(/<[^>]+>/g, ' ');
  const first100Words = plainText.trim().split(/\s+/).slice(0, 100).join(' ').toLowerCase();
  const inFirst100 = first100Words.includes(kw);
  const h2Matches = [...html.matchAll(/<h2[^>]*>(.*?)<\/h2>/gi)];
  const inH2 = h2Matches.some(m => m[1].toLowerCase().includes(kw));
  const score = Math.round(([inTitle, inFirst100, inH2].filter(Boolean).length / 3) * 100);
  return { inTitle, inFirst100, inH2, score };
}

export default function Dashboard() {
  const [targetKeyword, setTargetKeyword] = useState("");
  const [secondaryKeywords, setSecondaryKeywords] = useState("");
  const [tone, setTone] = useState<GenerateRequestTone>("Professional");
  
  const [generatedHtml, setGeneratedHtml] = useState<string | null>(null);
  const [wordCount, setWordCount] = useState<number>(0);
  const [seoScore, setSeoScore] = useState<{ inTitle: boolean; inFirst100: boolean; inH2: boolean; score: number } | null>(null);
  const [copied, setCopied] = useState(false);

  const { toast } = useToast();
  const generateMutation = useGenerateContent();

  const handleGenerate = () => {
    if (!targetKeyword.trim()) {
      toast({ title: "Error", description: "Target keyword is required.", variant: "destructive" });
      return;
    }

    generateMutation.mutate(
      { data: { targetKeyword, secondaryKeywords, tone } },
      {
        onSuccess: (result) => {
          setGeneratedHtml(result.content);
          setWordCount(result.wordCount);
          setSeoScore(calcSeoScore(result.content, targetKeyword));
          toast({ title: "Success", description: "Content generated successfully." });
        },
        onError: (err: unknown) => {
          const message =
            err instanceof Error
              ? err.message
              : typeof err === "object" && err !== null && "error" in err
              ? String((err as { error: unknown }).error)
              : "Failed to generate content. Please try again.";
          toast({ title: "Generation Failed", description: message, variant: "destructive" });
        }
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

  return (
    <div className="flex flex-col md:flex-row h-screen bg-background text-foreground overflow-hidden">
      {/* Sidebar */}
      <div className="w-full md:w-[360px] bg-card border-r border-border flex flex-col flex-shrink-0 h-full">
        <div className="p-6 border-b border-border flex items-center gap-3">
          <Zap className="text-primary w-6 h-6" />
          <h1 className="font-bold text-xl tracking-tight">SEO-Genius</h1>
        </div>

        <div className="p-6 flex-1 overflow-y-auto space-y-6">
          <div className="space-y-2">
            <Label htmlFor="targetKeyword">Target Keyword</Label>
            <Input 
              id="targetKeyword" 
              placeholder="e.g. best running shoes" 
              value={targetKeyword}
              onChange={(e) => setTargetKeyword(e.target.value)}
              data-testid="input-target-keyword"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="secondaryKeywords">Secondary Keywords</Label>
            <Textarea 
              id="secondaryKeywords" 
              placeholder="e.g. running shoes for flat feet, marathon shoes" 
              value={secondaryKeywords}
              onChange={(e) => setSecondaryKeywords(e.target.value)}
              className="resize-none h-24"
              data-testid="input-secondary-keywords"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="tone">Tone</Label>
            <Select value={tone} onValueChange={(val) => setTone(val as GenerateRequestTone)}>
              <SelectTrigger id="tone" data-testid="select-tone">
                <SelectValue placeholder="Select tone" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Professional">Professional</SelectItem>
                <SelectItem value="Conversational">Conversational</SelectItem>
                <SelectItem value="Data-Driven">Data-Driven</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <Button 
            className="w-full font-semibold" 
            size="lg" 
            onClick={handleGenerate}
            disabled={generateMutation.isPending}
            data-testid="button-generate"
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

          {seoScore && (
            <Card className="bg-background/50 border-border" data-testid="card-seo-score">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Live SEO Score</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="text-3xl font-bold text-primary flex items-end gap-2">
                  {seoScore.score}% <span className="text-sm font-medium text-muted-foreground pb-1">{seoScore.score >= 80 ? "— Excellent" : seoScore.score >= 50 ? "— Good" : "— Needs Work"}</span>
                </div>
                <div className="space-y-2 text-sm">
                  <div className="flex items-center gap-2">
                    {seoScore.inTitle ? <Check className="w-4 h-4 text-primary" /> : <X className="w-4 h-4 text-destructive" />}
                    <span className={seoScore.inTitle ? "text-foreground" : "text-muted-foreground"}>Keyword in Title (H1)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {seoScore.inFirst100 ? <Check className="w-4 h-4 text-primary" /> : <X className="w-4 h-4 text-destructive" />}
                    <span className={seoScore.inFirst100 ? "text-foreground" : "text-muted-foreground"}>Keyword in first 100 words</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {seoScore.inH2 ? <Check className="w-4 h-4 text-primary" /> : <X className="w-4 h-4 text-destructive" />}
                    <span className={seoScore.inH2 ? "text-foreground" : "text-muted-foreground"}>Keyword in H2 heading</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
        
        <div className="p-4 border-t border-border mt-auto bg-card/50">
          <div className="text-sm text-muted-foreground font-medium text-center">
            {wordCount > 0 ? `${wordCount} words generated` : "0 words"}
          </div>
        </div>
      </div>

      {/* Main Area */}
      <div className="flex-1 flex flex-col h-full overflow-hidden bg-background">
        <header className="h-16 border-b border-border flex items-center justify-between px-6 flex-shrink-0 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
          <div className="text-sm font-medium text-muted-foreground">Content Preview</div>
          <Button 
            variant="outline" 
            size="sm" 
            onClick={handleCopy}
            disabled={!generatedHtml || generateMutation.isPending}
            data-testid="button-copy"
          >
            {copied ? <ClipboardCheck className="w-4 h-4 mr-2 text-primary" /> : <Copy className="w-4 h-4 mr-2" />}
            {copied ? "Copied!" : "Copy to Clipboard"}
          </Button>
        </header>

        <main className="flex-1 overflow-y-auto p-6 md:p-12">
          {generateMutation.isPending ? (
            <div className="max-w-3xl mx-auto space-y-6">
              <Skeleton className="h-12 w-3/4" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
              <Separator className="my-8" />
              <Skeleton className="h-8 w-1/2" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-4 w-full" />
            </div>
          ) : generatedHtml ? (
            <article 
              className="prose prose-invert prose-primary mx-auto max-w-3xl prose-headings:font-bold prose-h1:text-4xl prose-p:leading-relaxed"
              dangerouslySetInnerHTML={{ __html: generatedHtml }}
            />
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-4">
              <div className="w-16 h-16 rounded-full bg-card flex items-center justify-center mb-4">
                <Zap className="w-8 h-8 text-primary/50" />
              </div>
              <h2 className="text-2xl font-bold">Ready to rank?</h2>
              <p className="text-muted-foreground">
                Enter your target keyword and let SEO-Genius craft a perfectly optimized blog post designed to climb the search results.
              </p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
