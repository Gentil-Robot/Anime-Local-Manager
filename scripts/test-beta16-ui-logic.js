#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const ROOT = path.resolve(__dirname, "..");
const app = fs.readFileSync(path.join(ROOT, "public", "app.js"), "utf8");
const alm = fs.readFileSync(path.join(ROOT, "public", "alm-v2.js"), "utf8");
const html = fs.readFileSync(path.join(ROOT, "public", "index.html"), "utf8");
const css = fs.readFileSync(path.join(ROOT, "public", "style.css"), "utf8");
const server = fs.readFileSync(path.join(ROOT, "server.js"), "utf8");

// 1. Le filtre de note de la bibliothèque doit rester opérationnel indépendamment d'Anime DNA.
const filteredStart = app.indexOf("function filteredAnimes()");
const filteredEnd = app.indexOf("\nfunction renderStats", filteredStart);
assert(filteredStart >= 0 && filteredEnd > filteredStart, "filteredAnimes introuvable");
const filterSandbox = {
  animes: [
    { title: "Chef d'œuvre", score: 10, status: "Completed", type: "TV", genres: ["Fantasy"] },
    { title: "Très bon", score: 8, status: "Completed", type: "TV", genres: ["Fantasy"] }
  ],
  activePersonalScoreFilter: 10,
  animeYear: () => "2024",
  $: id => ({ value: id === "sort" ? "title" : "" })
};
vm.createContext(filterSandbox);
vm.runInContext(app.slice(filteredStart, filteredEnd), filterSandbox);
const score10 = filterSandbox.filteredAnimes();
assert.strictEqual(score10.length, 1);
assert.strictEqual(score10[0].title, "Chef d'œuvre");

// 2. Les filtres de résultats CSV doivent isoler les catégories et la recherche.
const csvStart = app.indexOf("function csvPreviewItemMatchesView");
const csvEnd = app.indexOf("\nfunction renderCsvPreviewRows", csvStart);
assert(csvStart >= 0 && csvEnd > csvStart, "filtre CSV Beta 16 introuvable");
const csvSandbox = { csvPreviewFilter: "review", csvPreviewSearch: "" };
vm.createContext(csvSandbox);
vm.runInContext(app.slice(csvStart, csvEnd), csvSandbox);
assert.strictEqual(csvSandbox.csvPreviewItemMatchesView({ classification: "review", sourceTitle: "Shangri-La" }), true);
assert.strictEqual(csvSandbox.csvPreviewItemMatchesView({ classification: "anime", sourceTitle: "Shangri-La" }), false);
csvSandbox.csvPreviewFilter = "all";
csvSandbox.csvPreviewSearch = "dexter";
assert.strictEqual(csvSandbox.csvPreviewItemMatchesView({ classification: "non_anime", sourceTitle: "Dexter" }), true);
assert.strictEqual(csvSandbox.csvPreviewItemMatchesView({ classification: "review", sourceTitle: "Bastard!!" }), false);

// 3. La bannière ne doit plus être réouverte par la navigation seule.
assert(alm.includes('completionBanner")?.classList.add("hidden")'));
assert(!alm.includes('completionBanner")?.classList.toggle("hidden", Boolean(window.__almBulkJobRunning))'));
assert(app.includes("rememberCompletionBannerSnooze(hours = 168)"));
assert(server.includes("const retryCooldownMs = 7 * 24 * 60 * 60 * 1000"));
assert(server.includes("isMinorCompletionGapForBanner"));

// 4. Réglages et import : structure réellement simplifiée.
assert.strictEqual((html.match(/<details class="settings-section settings-disclosure">/g) || []).length, 4);
assert(html.includes('id="csvResultsSearch"'));
assert(html.includes('id="csvResultsVisibleCount"'));
assert(css.includes(".csv-import-workspace"));
assert(css.includes(".settings-disclosure > summary"));

// 5. V2.2.0 : le clic sur l'histogramme filtre les jaquettes dans Anime DNA,
// sans quitter la page ni modifier les filtres de la bibliothèque.
const galleryUi = fs.readFileSync(path.join(ROOT, "public", "v220-personal-insights.js"), "utf8");
const galleryModel = require(path.join(ROOT, "public", "v220-personal-insights-model.js"));
const gallery = [
  { id: 1, title: "Chef d'œuvre", score: 10 },
  { id: 2, title: "Très bon", score: "8" },
  { id: 3, title: "Sans note", score: "" },
  { id: 4, title: "Excellent", score: 10 }
];
const snapshot = JSON.stringify(gallery);
assert.deepStrictEqual(galleryModel.scoreGallery(gallery, "10").map(a => a.id), [1, 4]);
assert.deepStrictEqual(galleryModel.scoreGallery(gallery, "8").map(a => a.id), [2]);
assert.deepStrictEqual(galleryModel.scoreGallery(gallery, "all").map(a => a.id), [1, 4, 2]);
assert.deepStrictEqual(galleryModel.scoreGallery(gallery, "unrated").map(a => a.id), [3]);
assert.strictEqual(JSON.stringify(gallery), snapshot, "le filtre de jaquettes doit être non mutatif");
assert(alm.includes('data-dna-personal-score'));
assert(alm.includes('window.ALM_V220_SCORE_GALLERY?.render(animes'));
assert(!alm.includes('window.showLibraryByPersonalScore'), "Anime DNA ne doit plus rediriger vers la bibliothèque");
assert(app.includes('window.showLibraryByPersonalScore = showLibraryByPersonalScore'), "le filtre existant reste disponible indépendamment");
assert(css.includes('button.dna-score-column.is-clickable'));
assert(galleryUi.includes("b.setAttribute('aria-pressed'"));
assert(galleryUi.includes("b.onclick=()=>{filter=filter===value?'all':value;draw(true);}"));
assert(galleryUi.includes("window.ALM_CATALOG.openRecords(gallery,"));
const galleryTest = fs.readFileSync(path.join(ROOT, "scripts", "test-v220-personal-insights-ui.cjs"), "utf8");
assert(galleryTest.includes("ten.click()") && galleryTest.includes("nine.click()"), "le clic et la désélection restent vérifiés par le test DOM");
assert(galleryTest.includes("opened.rows.length"), "le test DOM vérifie la navigation entre les fiches");

console.log("OK Beta 16 UI : note Anime DNA, bannière, Réglages et import BetaSeries validés.");
