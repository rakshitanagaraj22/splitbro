# SplitBro — Splitwise + Pro (HTML, CSS, Java)

A reimagined, ad-free Splitwise web app with all core and Pro features unlocked:
- **Core**: Groups, Friends, 5 split modes (`equal`, `exact`, `percent`, `shares`, `adjustment`), multi-payer, debt simplification, recurring expenses, comments, audit log, soft-delete/restore, 8 languages, 105 currencies, fairness calculators, CSV export, and offline queue sync.
- **Pro Unlocked**: Unlimited expenses, live currency conversion, receipt scanning, proportional itemization (with shared items, tax & tip), interactive SVG charts & graphs, full-text + faceted expense search, and saved default splits.

## Option 1: Deploy to GitHub Pages (Static HTML/CSS/JS)
1. Push this repository to GitHub (`main` or `master` branch).
2. In **Settings → Pages**:
   - Choose **GitHub Actions** (uses `.github/workflows/pages.yml`), **or**
   - Choose **Deploy from a branch** → `main` → `/ (root)`.
3. On GitHub Pages, `app.js` automatically detects static hosting and activates `engine.js` (`localStorage` persistence + all 105 currencies, receipt parsing, itemization, debt simplification, charts, and CSV export).

## Option 2: Run Locally with Java 21 Backend
- Windows: double-click `run.bat` or run `.\run.ps1`
- Or manually:
  ```bash
  javac -d out src/splitbro/*.java src/splitbro/*/*.java
  java -cp out splitbro.Main 8080
  ```
- Open `http://localhost:8080/`
