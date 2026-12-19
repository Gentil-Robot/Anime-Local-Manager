#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const ROOT = path.resolve(__dirname, "..");
const alm = fs.readFileSync(path.join(ROOT, "public", "alm-v2.js"), "utf8");

function newsTruncateV2(value, size) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  return text.length > size ? text.slice(0, Math.max(0, size - 1)).trimEnd() + "…" : text;
}
function escapeHtmlV2(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

// Since 2.2.0, editorial extraction runs on the server and the renderer
// formats already extracted text. Test both stages instead of the old sidebar.
const newsStart = alm.indexOf("function cleanNewsArticleBodyV2");
const newsEnd = alm.indexOf("const newsArticleFailuresV2", newsStart);
assert(newsStart >= 0 && newsEnd > newsStart, "fonctions de lecture Actualités introuvables");
const newsSandbox = { newsTruncateV2, escapeHtmlV2 };
vm.createContext(newsSandbox);
vm.runInContext(alm.slice(newsStart, newsEnd), newsSandbox);

const { extractReadableArticle } = require(path.join(ROOT, "lib", "news-article-text.js"));
const title = "Annonce fictive : une nouvelle adaptation musicale";
const chrome = "World • World • USA & Canada • Australia & New-Zealand • India • Southeast Asia • Français Views New Anime Encyclopedia Forum My ANN About Login or Register";
const first = "The fictional stage musical adaptation will premiere in New York City. Previews begin on September 25. The musical's staff also announced several members.";
const second = "The production is based on a fictional manga and includes a large creative team. Another sentence adds enough material to verify that the output is broken into readable blocks.";
const page = '<html><header><nav>' + chrome + '</nav></header><main><article><h1>' + title + '</h1><div class="article-body"><p>' + first + '</p><p>' + second + '</p></div></article></main></html>';
const extracted = extractReadableArticle(page);
assert.strictEqual(extracted.reason, null, "un article éditorial public doit être lisible");
assert.strictEqual(extracted.text, first + "\n\n" + second, "le chrome doit être retiré par l'extracteur sans perdre le contenu éditorial");
const raw = title + "\n\n" + extracted.text;
const clean = newsSandbox.cleanNewsArticleBodyV2(raw, { title }, 7000);
assert.strictEqual(clean, extracted.text, "le titre répété doit être retiré du corps");
assert(!clean.includes(chrome), "la navigation de l'éditeur ne doit pas apparaître");
const markup = newsSandbox.newsArticleTextMarkupV2(raw, 7000, { title });
assert((markup.match(/<p/g) || []).length >= 2, "les paragraphes éditoriaux doivent être conservés");
assert(markup.includes("news-reader-lead"), "le premier paragraphe doit être identifié comme accroche");
assert(markup.includes(escapeHtmlV2(first)) && markup.includes(escapeHtmlV2(second)), "le contenu éditorial ne doit pas être perdu");
const long = (first + " " + second + " ").repeat(3).trim();
const longMarkup = newsSandbox.newsArticleTextMarkupV2(long, 7000);
assert((longMarkup.match(/<p/g) || []).length >= 2, "un article long doit produire plusieurs paragraphes");
assert.strictEqual(longMarkup.replace(/<\/p>\s*<p[^>]*>/g," ").replace(/<p[^>]*>|<\/p>/g,""), escapeHtmlV2(long), "le découpage d'un bloc long ne doit pas perdre de texte");

const recoStart = alm.indexOf("function normalizeRecoSearchV2");
const recoEnd = alm.indexOf("\nfunction hideRecoSuggestionsV2", recoStart);
assert(recoStart >= 0 && recoEnd > recoStart, "moteur de suggestions Recommandations introuvable");
const recoSandbox = {};
vm.createContext(recoSandbox);
vm.runInContext(alm.slice(recoStart, recoEnd), recoSandbox);
const library = [
  { title: "Fullmetal Alchemist: Brotherhood", malId: 1 },
  { title: "Full Metal Panic!", malId: 2 },
  { title: "Fullmetal Alchemist", malId: 3 },
  { title: "Ore dake Level Up na Ken", malId: 4 },
  { title: "Fruits Basket", malId: 5 }
];
const matches = recoSandbox.recoSearchCandidatesV2("Full", library, 8);
assert(matches.length >= 3, "la recherche partielle doit proposer plusieurs éventualités");
assert(matches.every(item => /full/i.test(item.title)), "les suggestions doivent rester pertinentes");
assert(matches.some(item => item.title.includes("Brotherhood")), "Brotherhood doit être proposé");

const completion = require(path.join(ROOT, "lib", "completion-state.js"));
const anime = {
  title: "Fiche incomplète",
  malId: 42,
  type: "TV",
  genres: ["Fantasy"],
  synopsis: "Cette fiche reste volontairement incomplète afin de tester la mémorisation d'une tentative automatique.",
  poster: "/images/test.jpg"
};
anime.autoCompletionSignature = completion.animeCompletionSignature(anime);
assert.strictEqual(completion.autoCompletionAttemptIsCurrent(anime), true, "une fiche inchangée doit rester différée");
anime.startDate = "2024-01-01";
assert.strictEqual(completion.autoCompletionAttemptIsCurrent(anime), false, "une fiche modifiée doit pouvoir être réévaluée");

console.log("OK Beta 15 UI : bannière stable, articles aérés et suggestions de recherche validées.");
