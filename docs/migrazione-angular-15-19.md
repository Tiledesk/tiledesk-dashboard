# Piano di migrazione Angular 14 → 19

Dashboard Tiledesk — percorso incrementale (non solo Angular 15).

**Stato attuale:** Angular **16.2.12** (CLI/DevKit 16.2.16, Material/CDK 16.2.14), TypeScript **5.1.6**, zone.js **0.13.3**, RxJS **6.x**, Firebase **7**. Fase 2: codice e build ok, **smoke test manuale da fare**. Partenza del piano: Angular 14.2.x.

**Obiettivo:** Angular **19.x** patchato (sicurezza advisory), toolchain moderna, meno dipendenze legacy a runtime.

---

## Principi

1. **Una major Angular alla volta** (`ng update`), con build + smoke test tra uno step e l’altro.
2. **Pulizia legacy in parallelo** dove non dipende dalla major (jQuery, script globali, moduli da eliminare).
3. **Non usare `npm audit fix --force`** per saltare a Angular 21: seguire `update.angular.io`.
4. **Material/CDK** sempre alla **stessa major** del core a ogni step.
5. **UI Material Dashboard** (SCSS `assets/sass/md/`) può restare durante le major; migrazione visiva a `@angular/material` è track separato.

---

## Cosa è già stato fatto (baseline)

| Elemento | Stato |
|----------|--------|
| jQuery / `bootstrap-material-design` JS | Rimossi da `package.json` e `angular.json` |
| `$.material.init()` | Sostituito da `MaterialDesignInitService` + `CheckboxMaterialMarkupDirective` |
| `notification-email` iframe | Senza jQuery |
| Toast | `ngx-toastr` |
| Tooltip preview richieste | CDK Overlay |
| `perfect-scrollbar` | Rimosso; scroll nativo CSS |
| `@angular/platform-server` | Rimosso da `package.json` (nessun SSR: no `server.ts` / `ServerModule`; deploy SPA + nginx/S3) |
| `classlist.js` | Rimosso da `package.json` e `polyfills.ts` (polyfill IE per `classList` / `ngClass` su SVG) |
| `web-animations-js` | Rimosso da `package.json` e `polyfills.ts` (polyfill Web Animations API; `@angular/animations` usa API nativa) |
| `scrollto-with-animation` | Rimosso da `package.json`; sostituito da `scrollElementWithAnimation()` in `src/app/utils/scroll-element.util.ts` (`requestAnimationFrame` + easing `easeInOutCirc`) |
| `ngx-skeleton-loader` | Rimosso da `package.json` (nessun `<ngx-skeleton-loader>` attivo; skeleton via CSS) |
| `ngx-mat-timepicker` | Rimosso da `package.json` e `app.module` (orfano; ore con `<input type="time">`) |
| `sweetalert` (v1) | Rimosso da `package.json`; modali migrate a **`sweetalert2`** (`Swal.fire`) |
| Moduli UI bot / CDS in-dashboard | Rimossi (vedi tabella sotto); design chatbot via **`cdsBaseUrl`** esterno (`goToCDSVersion` in `util.ts`) |
| `PerfectScrollbarTdDirective` | Rimossa (`td-perfect-scrollbar/`) |
| `navbar-for-panel` | Rimosso (`components/navbar-for-panel`); non più in `ComponentsModule` |
| Dropdown BS3 (`data-toggle`) | In **`src/app`**: nessun `data-toggle`; dropdown con `data-bs-toggle` o toggle Angular |
| `angular-cc-library` | Rimossa da `package.json`, `app.module.ts` e `project-edit-add` (form CC commentato nel template) |
| `ng-image-slider` | Rimosso da `package.json` e `app.module.ts` (nessun utilizzo residuo in `src/`) |
| TSLint → ESLint | `tslint` e `tslint.json` rimossi; migrato a `@angular-eslint@15.2.1` + `eslint@8` (`.eslintrc.json`, builder `@angular-eslint/builder:lint` in `angular.json`) |
| Peer dependency Angular 15 | `ng-select` 10, `ngx-toastr` 16, `sat-popover` 10.1.0, `angular-shepherd` 15, `apexcharts` 3.54 — vedi § Fase 1 |
| **Angular Material 15 (MDC)** | Override centralizzati in `src/assets/css/material-mdc-overrides.scss`, `cards-table.scss` (icon button liste), `navbar-quotas-usage-menu.scss`; `MatSnackBar` rimosso → toast; vedi § **Material 15 — componenti MDC** |

### Componenti e cartelle rimossi (Fase 0.2)

| Area | Path / componenti | Note |
|------|-------------------|------|
| **Native bot** | `bots/native-bot`, `native-bot-select-type`, `native-bot-sidebar` | Route commentate in `app.routing.ts` |
| **Tilebot (UI legacy)** | `bots/tilebot` (+ form, add-edit, list-fields), `tilebot-select-type`, `tilebot-sidebar`, `tilebot.module.ts` | Tipo bot `tilebot` resta in API/lista; editor → CDS esterno |
| **Chatbot Design Studio (in-app)** | Intera cartella `chatbot-design-studio/` (incl. `cds-dashboard`, intents, rules, `cds-base-element`, …) | Lazy load CDS commentato; modulo non più nel bundle |
| **FAQ legacy** | `bots/faq-edit-add`, `bots/faq-test` (+ `faq-test-train-bot`) | Rimossi; **`bots/faq`** resta solo per **dettaglio/modifica bot external** (e altri tipi legacy in UI), non più per gestione intenti (→ CDS esterno per tilebot/tiledesk-ai) |
| **Rasa (pagina dedicata)** | `bots/rasa-bot` | Integrazione Rasa dove ancora prevista da altri flussi |
| **Perfect Scrollbar** | `_directives/td-perfect-scrollbar/perfect-scrollbar-td.directive.ts` | Allineato a rimozione npm `perfect-scrollbar` |
| **File obsoleto** | `department-edit-add/old_department-edit-add.component.ts` | — |
| **Navbar panel** | `components/navbar-for-panel` (+ service, spec) | Rimosso da `components.module` e template WS for-panel |

**Ancora presenti (pulizia residua):**

| Elemento | Stato |
|----------|--------|
| `documentation/tutorial-components.html` | Opzionale: ancora `data-toggle` BS3 (demo Material Dashboard, non nel bundle Angular) |

### Stack z-index (non alzare `.cdk-overlay-container` oltre 1050)

- **Produzione / baseline:** `.cdk-overlay-container { z-index: 1050 }` (dal 2022, allineato a Bootstrap modal).
- **Non** portare il container a 1060+ “globalmente”: rompe `ng-select` con `appendTo="body"` (pannello ~1050 finisce sotto il dialog).
- Tooltip richieste: solo `.cdk-overlay-pane.td-request-preview-overlay` / `.custom-ng2-tooltip` a `1061` (ordine **dentro** il container).
- Sidebar resta `1052`: i dialog Material non coprono la colonna icone (comportamento storico).
- Se una regressione overlay compare, intervenire sul **pane** specifico, non sul container.

---

## Fase 0 — Pre-migrazione (prima del 15)

**Obiettivo:** binario pulito e meno sorprese ai primi `ng update`.

**Stato:** lavoro Fase 0 completato nel working tree (~**460 file** tra modifiche, eliminazioni e nuovi file). Va **committato su Angular 14** prima di `ng update` (la CLI rifiuta il repo sporco: `Repository is not clean`).

### 0.0 Riepilogo changeset Fase 0 (~460 file)

Commit consigliato **solo Fase 0**, separato dal successivo commit `ng update` 14 → 15.

| Area | Cosa include (indicativo) |
|------|---------------------------|
| **Moduli / componenti rimossi** | `chatbot-design-studio/` (CDS in-app), `tilebot/*`, `native-bot*`, `faq-edit-add`, `faq-test`, `rasa-bot`, `navbar-for-panel`, `PerfectScrollbarTdDirective` |
| **Routing / moduli Angular** | `app.routing.ts`, `app.module.ts`, `components.module.ts`, moduli WS/bots aggiornati |
| **Dipendenze npm** | Rimossi: `perfect-scrollbar`, `classlist.js`, `web-animations-js`, `scrollto-with-animation`, `ngx-skeleton-loader`, `sweetalert` v1, `@angular/platform-server` (già in baseline) |
| **Polyfill / build** | `polyfills.ts`, `angular.json`, `package.json`, `package-lock.json` |
| **UI / scroll / overlay** | Scroll nativo (sidebar, chat, `.main-panel`), policy z-index CDK 1050, `scroll-element.util.ts`, tooltip richieste CDK |
| **SweetAlert** | Migrazione `swal()` → `Swal.fire` (widget-set-up, project-edit-add, integrations, ws-requests-list, activate-appsumo, faq, …) |
| **Bootstrap** | `src/app` già su `data-bs-toggle` (nessun `data-toggle` nell’app) |
| **Altro codice** | Fix i18n KB modal, upload FAQ bot native, rimozione commenti morti (`notification-email`), aggiornamenti WS/for-panel |
| **Documentazione** | `docs/migrazione-angular-15-19.md` (questo file) |

**Workflow Git prima del 15:**

```bash
# 1) Verificare cosa entra nel commit (escludere environment.ts locale se solo dev)
git status

# 2) Commit Fase 0 su Angular 14 ancora
git add -A   # oppure selezione file mirata
git commit -m "chore: Fase 0 pre-migrazione Angular 15 (legacy cleanup, ~460 file)"

# 3) Gate
npm install
ng build --configuration=production

# 4) Solo con working tree pulito
ng update @angular/core@15 @angular/cli@15
ng update @angular/material@15
# 5) Allineare peer dependency (tabella § Fase 1) se ERESOLVE su ng-select, angular-cc-library, …
npm install
ng build --configuration=production
```

**Nota:** `environment.ts` con URL/API di dev locali — non includerlo nel commit Fase 0 se non è intenzionale per tutti gli ambienti.

### 0.1 Dipendenze e script globali

| Azione | Priorità | Note |
|--------|----------|------|
| ~~Rimuovere `@angular/platform-server`~~ | Fatto | Nessun SSR nel repo; restano `platform-browser` / `platform-browser-dynamic` |
| ~~`perfect-scrollbar`~~ | Fatto | Rimosso da npm, `angular.json`, codice TS |
| ~~`classlist.js` / `web-animations-js`~~ | Fatto | Rimossi da npm e `polyfills.ts`; target evergreen (no IE11) |
| ~~`scrollto-with-animation`~~ | Fatto | Pacchetto non più mantenuto; helper nativo in `scroll-element.util.ts`. Usato in `ws-requests-served` / `ws-requests-unserved` per ripristinare `scrollTop` di `.main-panel` al ritorno dalla chat |
| Valutare `moment.js` globale vs `moment` + `ngx-moment` npm | Media | Spesso ridondante |
| ~~Rimuovere `npm` da `dependencies`~~ | Fatto | Rimossi `npm`, `install`, `karma-cli`; `@types/node` aggiornato a `^18.18.0` |
| ~~`sweetalert` (v1)~~ | Fatto | Rimosso da npm; restano `sweetalert2` + `@sweetalert2/ngx-sweetalert2` |
| ~~Rimuovere pacchetti inutili: `install`~~ | Fatto | Rimosso insieme a `npm` e `karma-cli` |

### 0.2 Codice morto / moduli da eliminare

| Voce | Stato |
|------|--------|
| ~~`native-bot`~~, ~~`native-bot-select-type`~~, ~~`native-bot-sidebar`~~ | **Fatto** |
| ~~`tilebot`~~ (UI in-dashboard), ~~`tilebot-select-type`~~, ~~`tilebot-sidebar`~~ | **Fatto** |
| ~~`chatbot-design-studio/`~~ (incl. ~~`cds-dashboard`~~) | **Fatto** — CDS solo esterno |
| ~~`faq-edit-add`~~, ~~`faq-test`~~ | **Fatto** |
| ~~`rasa-bot`~~ (componente pagina) | **Fatto** |
| ~~`PerfectScrollbarTdDirective`~~ | **Fatto** |
| ~~`navbar-for-panel`~~ | **Fatto** — rimosso da `components.module` e viste for-panel |
| ~~`data-toggle` → `data-bs-toggle`~~ | **Fatto** in `src/app` (navbar, bots-list, tags, contacts, WS, …); residuo solo docs statiche |
| ~~Import / commenti PS in `notification-email`~~ | **Fatto** — non c’erano import; rimossa sola riga `// setPerfectScrollbar()` (metodo inesistente) |

### 0.3 Tooling

| Azione | Quando |
|--------|--------|
| ~~Sostituire **TSLint** → **ESLint** (`ng add @angular-eslint`)~~ | **Fatto** (`@angular-eslint@15.2.1`, `eslint@8`, `.eslintrc.json`; rimossi `tslint` e `tslint.json`; residui `tslint:disable` da ripulire gradualmente) |
| Valutare abbandono **Protractor** → Cypress/Playwright | Non blocca il 15; necessario prima del 19 |
| Documentare smoke test manuali (checklist sotto) | Subito |

### 0.4 Sicurezza (interpretazione audit)

- CVE su `@angular/*` si chiudono sul **19 patchato**, non restando al 15.
- Molte segnalazioni su **webpack/dev-server** sono rischio **build/CI**, non bundle browser — comunque si riducono aggiornando CLI a ogni step.

**Gate Fase 0:**

1. Commit (o branch dedicato) con il changeset ~460 file sopra — **repo pulito** (`git status` senza modifiche pendenti).
2. `ng build` production ok su **Angular 14**.
3. Smoke test checklist verde (sotto).
4. Nessun `$` attivo in `src/`.

Solo dopo il punto 1–2: avviare **Fase 1** (`ng update`).

---

## Fase 1 — Angular 14 → 15

**Guide:** https://update.angular.io/?v=14.0-15.0

**Prerequisito:** Fase 0 committata (vedi §0.0). `ng update` fallisce con `Repository is not clean` se restano modifiche non committate.

### Comandi indicativi

```bash
ng update @angular/core@15 @angular/cli@15
ng update @angular/material@15
```

### Attività tipiche

- TypeScript → **4.9** (verificare requisito esatto della 15.2)
- `zone.js` compatibile con 15
- Controllare breaking: `Router`, `HttpClient`, tipi strict, `providedIn`, eventuali deprecazioni template
- ~~`@ng-select/ng-select` 9 → **10.0.4**~~ (v9 peer `<15.0.0` — vedi § peer dependency)
- ~~`ngx-toastr` 12 → **16.2.x**~~ (Angular 15: errore `ToastInjector` / `Injector.get` con v12 — vedi sotto)
- ~~Peer dependency terze parti~~ — allineate in `package.json` (tabella sotto); `npm install` senza `--legacy-peer-deps` se lockfile aggiornato
- `@ncstate/sat-popover` **10.1.0** → test su KB scrape summary

### Legacy (non blocca il 15)

- ~~`perfect-scrollbar`~~ — **fatto in Fase 0:** rimosso da npm/`angular.json`/codice; scroll nativo CSS su `.main-panel`, sidebar (barra nascosta), `#chat-wpr`, pannelli WS.
- **`ng-select` in modali Material** — non usare `dropdownPanelClass` + `z-index` globale sul pannello (era un cerotto). Tenere `.cdk-overlay-container` a **1050**; `appendTo="body"` resta ok. Se serve, intervenire solo sul pane CDK specifico (vedi sezione stack z-index in baseline).

**Gate Fase 1:** build prod, `ng serve`, smoke test, deploy staging.

### Errore noto: `ToastInjector` / `Injector.get` (TS2416)

Dopo `ng update` su core 15, con **`ngx-toastr@12`** la build fallisce:

```text
error TS2416: Property 'get' in type 'ToastInjector' is not assignable to the same property in base type 'Injector'.
```

**Causa:** Angular 15 ha cambiato la firma di `Injector.get`; ngx-toastr 12–14 non è allineato.

**Fix:** `npm i ngx-toastr@16.2.0` (matrice ufficiale: **16.x → Angular 15**). Non modificare `node_modules/ngx-toastr/.../toast-injector.d.ts` a mano.

**Anche da fare nello stesso step:** `ng update @angular/material@15` (se core è 15 e Material resta 14, compaiono altri errori di peer/types).

### Peer dependency durante `ng update @angular/material@15`

| Messaggio | Causa | Fix |
|-----------|--------|-----|
| `ngx-mat-timepicker` → Material ^14 | Pacchetto **già rimosso** dal repo; compare se `package-lock.json` / `node_modules` sono vecchi | `npm install` dopo pull; non deve essere in `package.json` |
| `@ncstate/sat-popover` → CDK ^14 | **`@10.0.x`** è per Angular **14** | **`@ncstate/sat-popover@10.1.0`** (peer CDK/core/common **^15**) |

Dopo gli aggiustamenti Material/sat-popover/toastr:

```bash
npm install
ng update @angular/material@15   # se non ha già aggiornato package.json
ng build --configuration=production
```

### Peer dependency: `npm install` dopo core 15 (`ERESOLVE`)

Con **npm 7+** ogni pacchetto con peer su Angular 14 blocca l’install se il progetto è già su **15**. Messaggi tipici: `While resolving: @ng-select/ng-select@9.1.0`, `angular-cc-library@3.0.1`, ecc.

**Regola:** usare la riga della matrice ufficiale del pacchetto per **Angular 15**; evitare `^` su minor che risolvono a major successive (es. `angular-cc-library@^3.1.0` → 3.5.x per Angular 19).

| Pacchetto | Prima (Angular 14) | Dopo (Angular 15) | Peer / nota |
|-----------|-------------------|-------------------|-------------|
| `@ng-select/ng-select` | ^9.0.2 | **^10.0.4** | v9: `@angular/common` `<15.0.0`; v10.0.1+: `<16.0.0`. API `NgSelectModule` invariata |
| ~~`angular-cc-library`~~ | ^3.0.0 | **Rimosso** (era 3.1.0) | Form CC commentato in `project-edit-add`; rimossa prima del passaggio ad Angular 16 |
| `angular-shepherd` | ^14.0.0 | **15.0.0** (pin) | 14.x: `^14.0.1`; **15.0.0**: `^15.0.0`. Tour sidebar / KB (`ShepherdService`) |
| `apexcharts` | ^4.1.0 | **^3.54.1** | `ng-apexcharts@1.7` peer `apexcharts@^3.36`; v4 non compatibile con 1.7.x |
| ~~`ng-image-slider`~~ | ^6.0.0 | **Rimosso** (era 7.0.0) | Nessun utilizzo residuo in `src/`; rimossa riga commentata `SlideshowModule` in `app.module` |
| `ngx-toastr` | 12 | **^16.2.0** | Vedi § `ToastInjector` |
| `@ncstate/sat-popover` | 10.0.x | **10.1.0** | CDK/core 15 |
| `@angular/material` / `cdk` | 14.2 | **^15.2.9** | Allineati tra loro (max patch 15.2.9 su npm per CDK/Material) |

```bash
# Dopo pull con package.json aggiornato
npm install
ng build --configuration=production
```

Se restano conflitti **non** coperti dalla tabella: `npm install --legacy-peer-deps` come ultima risorsa, documentare il pacchetto in questa sezione.

### Material 15 — componenti MDC (stile dashboard)

Con `@angular/material@15` i componenti usano implementazione **MDC** (`mat-mdc-*`). Gli stili scritti per Angular 14 (`.mat-form-field-wrapper`, `.mat-checkbox-background`, `.mat-dialog-container` sul solo host, `.mat-slide-toggle-bar`, ecc.) **non matchano più** il DOM e vanno ignorati o sostituiti.

#### File e ordine di caricamento

| File | Ruolo |
|------|--------|
| `src/assets/css/material-mdc-overrides.scss` | **Unica fonte** per override MDC globali (dopo `deeppurple-amber.css` in `angular.json`) |
| `src/assets/css/navbar-quotas-usage-menu.scss` | Menu overlay quote navbar (`#usage-stats`, `.quota-pie`) — panel in CDK overlay |
| `src/assets/css/demo.scss` | Regole Material legacy **commentate/rimosse** con puntatore al file sopra |
| `src/app/core/td-date-formats.ts` | `MAT_DATE_FORMATS` / `DateAdapter` — formato data **DD/MM/YYYY** per datepicker/range |

**Regola per il team:** non aggiungere nuovi `::ng-deep` su classi pre-MDC; estendere `material-mdc-overrides.scss` o classi BEM sul componente (layout locale).

#### Mappatura selettori (AM14 → AM15)

| Componente | AM14 (non più valido) | AM15 / override |
|------------|---------------------|-----------------|
| Form field outline | `.mat-form-field-outline`, `.mat-form-field-infix` | `.mdc-notched-outline__*`, `.mat-mdc-form-field-infix` |
| Floating label | `.mat-form-field-label-floating` (host) | `.mdc-floating-label--float-above` |
| Checkbox checked | `.mat-checkbox-background` | `.mdc-checkbox__background` + token `--mdc-checkbox-selected-*` |
| Slide toggle | `.mat-slide-toggle-bar` / `.mat-slide-toggle-thumb` | `.mdc-switch__track`, `.mdc-switch__handle` |
| Dialog | `.mat-dialog-container` (bordi sul host), `.mat-dialog-actions` padding | `.mdc-dialog__surface` dentro `mat-mdc-dialog-container`; actions `.mdc-dialog__actions` con `padding: 8px 8px 16px 8px` |
| Progress spinner | `.mat-progress-spinner` (solo host) | `mat-progress-spinner` / `mat-spinner` + `.mat-mdc-progress-spinner`; `circle` nel SVG; baseline blu `var(--blue-20)` in override globale |
| Tooltip | stili solo su `.mat-tooltip` | `.mdc-tooltip__surface` + variabili `--mdc-plain-tooltip-*` |
| Tab | `.mat-tab-label` | `.mdc-tab__text-label`, `--mdc-tab-indicator-active-indicator-color` |
| Button | `.mat-button` | `.mat-mdc-button`, `.mdc-button__label` (il colore testo va sulla **label**, non solo sul host) |
| Icon button | `.mat-icon-button` | `.mat-mdc-icon-button` — dimensioni icone/touch target diverse (liste: `cards-table.scss`) |
| Table (`mat-table`) | `.mat-table`, `.mat-header-row`, `.mat-header-cell` | `.mat-mdc-table`, `.mdc-data-table__header-row` (default **56px**), `.mat-mdc-header-cell` |
| Snack bar | `MatSnackBar` / `.mat-snack-bar-container` | **Rimosso** dal progetto → `NotifyService` + `ngx-toastr` (`DashboardToastrService`) |

#### Contenuto di `material-mdc-overrides.scss` (per area)

| Area | Comportamento ripristinato / allineato ad AM14 |
|------|-----------------------------------------------|
| **mat-form-field outline** | `font-family`, `letter-spacing: normal`, bordo `#e4e4e4`, focus `var(--blue-20)`, label centrata a riposo (`.mdc-floating-label:not(.mdc-floating-label--float-above)`), errori `#f44336`; escluso `.td-date-range-picker` |
| **`.custom-namespace-mat-form-field`** | Outline pill KB add-namespace |
| **`.kb-chip-field`** | Chip in outline fields |
| **`.td-date-range-picker`** | Fill compatto, bordo custom, clear esterno; calendario popup + toggle attivo blu `var(--blue-20)` (non viola tema). Usato in **Attività** e **storico WS**; legacy `analytics/old` |
| **mat-autocomplete** | `letter-spacing: normal` su panel e opzioni |
| **mat-slide-toggle** | Colori AM14 (blu checked, grigio unchecked, disabled chiaro), label `font-weight: 400`, `letter-spacing: normal` |
| **mat-checkbox** | Checked `var(--blue-20)` + spunta bianca (`.mat-accent`, `.home-settings-checkbox`) |
| **mat-menu** | Dashlet home: `class="home-dashlet-menu"` su `<mat-menu>`, `letter-spacing: normal`, layout checkbox + label |
| **mat-tab-group / mat-tab-nav-bar** | Active `var(--blue-20)`, underline, ripple (non viola tema) |
| **mat-mdc-button** | `letter-spacing: normal`, `padding: 0 14px` (esclusi icon button) |
| **mat-dialog** | `border-radius` su surface, `letter-spacing: normal`, `.mdc-dialog__actions` / `[mat-dialog-actions]` con `padding: 8px 8px 16px 8px` (bottom 16px come AM14), bottoni `.mat-dialog-ok-btn` / `.mat-dialog-close-btn` / `.mat-dialog-ko-btn` con `.mdc-button__label { color: #fff }` |
| **mat-table** | Vedi override per componente (es. `automation-create` `.custom-csv-table`) — altezza header, padding celle, hover riga |
| **mat-icon-button** (liste) | `cards-table.scss`: `.cl-card-action-btn-wpr > .mat-mdc-icon-button` 40×40px, icone 18px |
| **MatSnackBar** | Eliminato: `MatSnackBarModule` rimosso da `components.module`; stili snack-bar tolti da `demo.scss` / override |
| **matTooltipClass** | Registry centralizzato (`.custom-mat-tooltip`, `.mat-white-tooltip`, `.sb-mat-tooltip`, `.sb-busy-mat-tooltip`, settings sidebar, widget-setup, FAQ table, error, …) su `.mdc-tooltip__surface`; baseline `border-radius: 2px` su tutti i `.mat-mdc-tooltip` |
| **`.regex-list-field` / `.url-list-field`** | Righe readonly modali regex / whitelist domini: outline → solo sottolineatura, no box; `padding: 0` su wrapper lista |
| **`.regex-slash-field`** | Padding orizzontale `0 10px` su wrapper per slash `/` (solo campo pattern regex, non liste) |
| **mat-slider** | Palette modal-preview-settings (sezione dedicata nel file) |
| **`.percentage-input-suffix`** | `%` prima degli stepper nei campi `type="number"` (modali load distribution) |
| **mat-progress-spinner / mat-spinner** | Baseline blu `var(--blue-20)` su tutti gli spinner standalone; `.quote` / `.quota-pie` (home/navbar): posizione assoluta, anello `#e8e9ed`; `*-runned-out` → `#f55a4e` |

#### Modifiche template / convenzioni HTML

| Pattern | Note |
|---------|------|
| `appearance="outline"` | Standard per modali KB/bot (non `fill` legacy); stili in override globale |
| `mat-dialog-close-btn` / `mat-dialog-ok-btn` | Classi dashboard su `mat-button` nelle `mat-dialog-actions` (non `btn-close` Bootstrap). In MDC il testo è in `.mdc-button__label` |
| Bottoni dialog annidati in `<div>` | Gli override usano selettore **discendente** (`.mat-mdc-dialog-actions .mat-dialog-ok-btn`), non solo figlio diretto `>` — vedi `automation-upload-csv` (`.btn-after-upload-wpr`) |
| `mat-table` su `<table>` | Resta HTML nativo; classi riga/cella diventano `mat-mdc-*` / `mdc-data-table__*` — aggiornare SCSS componente, non solo `.mat-header-row` |
| `mat-menu` dashlet home | `class="home-dashlet-menu"` + checkbox `class="home-settings-checkbox"` |
| `matSuffix` percentuale | Usare `.percentage-input-suffix` con `%` + pulsanti step (vedi `edit-groups-load-distribution-modal`) |
| Date range | Classe `.td-date-range-picker` + `td-date-formats.ts` (DD/MM/YYYY). **Attivo:** Attività (`activities-new` + modali `activities-list-chart-modal` / `teammate-activities-chart-modal`), storico WS (`history-and-nort-convs`), demo statica (`activities-static`). **Analytics principale:** `analytics-new` → iframe embed (`analytics-new.component.html`), **senza** date range Material in-dashboard. Legacy: `project/:id/analytics/old` e metriche (`analytics.module`, `tags-analytics`) |

#### Pulizia SCSS componenti (esempi)

Rimossi/commentati `::ng-deep` legacy e duplicati; commento `// → material-mdc-overrides.scss` dove applicabile:

- Modali KB: `modal-add-namespace`, `modal-chatbot-name`, `modal-urls-knowledge-base`, `kb-scrape-settings`, `modal-preview-settings`, …
- Bot: `create-chatbot-modal`, `create-flows-modal`, …
- Home: quote spinner spostato da `home.component.scss` a override globale
- Department: `edit-groups-load-distribution-modal`, `edit-load-distribution-modal`
- Integrations: `mcp-tools-modal` (`mat-dialog-close-btn`, `tabindex="-1"` su icon close)
- **Automation:** `automation-create.component.scss` — `.custom-csv-table` con selettori MDC (`mat-mdc-table`, `mdc-data-table__header-row` 40px, celle allineate)
- **Automation:** `automation-upload-csv.component.scss` — `.mdc-button__label` su ok/close (fallback locale oltre all’override globale)
- **Liste:** `cards-table.scss` — action icon MDC su Users / Bots / Groups
- **KB:** `modal-upload-file` — tab Carica/Da URL, import da URL (`.file-url-input`), contesto situato, regex chunking; errore upload → messaggio + **Sfoglia** (`resetUploadForRetry`, torna alla drop zone); tab stile da override globale `mat-tab-group`
- **KB:** `knowledge-base-table` — tabella Bootstrap: `table-layout: auto`, larghezze `th.kb-th-*`, ellipsis Nome (`max-width: 0` + `.kb-name-col-inner`); thead `padding: 8px 12px 12px`
- **Widget:** `widget-domains-withelist-modal` — modale regex: layout form (Aggiungi fuori dalla lista), `regex-list-field` + `regex-slash-field`, `div` al posto di `mat-list`
- **Progetto:** `urls-whitelist` — stesso pattern liste readonly (`url-list-field`), layout full-width
- **Sidebar:** `menuElementSupport` — `.mat-mdc-menu-panel.menuElementSupport` + `margin-left` overlay; `sb-mat-tooltip` offset fuori sidebar
- **Toast al posto di snack-bar:** `users`, `bots-list`, `auth.guard`, `sidebar-user-details` (warning via `NotifyService.showWidgetStyleUpdateNotification`)

#### Fix applicati sul branch (regressioni UI tipiche AM15)

| Area | Sintomo AM15 | Causa | Fix |
|------|----------------|-------|-----|
| **Dialog actions** (tutte le `mat-dialog`, es. `modal-upload-file`) | Bottoni Annulla/Indicizza troppo vicini al bordo inferiore | MDC `.mdc-dialog__actions` ha padding default più stretto di AM14 `.mat-dialog-actions` | `padding: 8px 8px 16px 8px` su `.mdc-dialog__actions` / `.mat-mdc-dialog-actions` in `material-mdc-overrides.scss` |
| **Dialog Continue** (`automation-upload-csv`) | Testo “Continue” nero dopo upload CSV | MDC mette il testo in `.mdc-button__label`; override globale usava solo `> .mat-dialog-ok-btn` (figlio diretto) ma il bottone è in `.btn-after-upload-wpr` | Selettore discendente in `material-mdc-overrides.scss` + `.mdc-button__label` nel componente |
| **`mat-table` CSV** (`automation-create`) | Header alto (~56px), testo disallineato | Classi `.mat-header-row` / `.mat-table` non matchano; MDC imposta `height: 56px` su `.mdc-data-table__header-row` | `.custom-csv-table` con selettori MDC + header 40px, `vertical-align: middle` |
| **Icon button liste** | Icone azione troppo grandi | `.mat-icon-button` → `.mat-mdc-icon-button` (DOM/padding diversi) | `cards-table.scss` |
| **Snack bar** | Stili morti / API deprecata | `MatSnackBar` non allineato al flusso toast esistente | Rimosso modulo; notifiche via `ngx-toastr` |
| **Modale Import file KB** (`modal-upload-file`) | Tab, URL, chunking, errore upload | Refactor funzionale + tab Material; accent/underline da override globale | Tab ok; input URL nativo; se upload fallisce: testo `FileUploadFailed` + bottone **Sfoglia** (reset UI, non re-upload automatico) |
| **Modale regex whitelist** (`widget-domains-withelist-modal`) | Liste strette, `mat-list` MDC, slash/fill | `mat-list` + `fill` + flex con bottone Aggiungi | `div.regex-list` + `regex-list-field` outline underline + `regex-slash-field`; form a due righe |
| **Modale domini consentiti** (`urls-whitelist`) | Come regex: box outline, larghezza, cestino | `mat-list` + layout flex | `url-list-field`, lista full-width sotto riga input+Aggiungi |
| **Sidebar menu support** | Menu sopra sidebar (offset) | Solo `.mat-menu-panel` in SCSS | `.mat-mdc-menu-panel.menuElementSupport` + `margin-left: 65px` |
| **Tooltip sidebar** (`sb-mat-tooltip`) | Sopra sidebar, angoli squadrati | MDC tooltip + posizionamento | `border-radius` globale + `margin-left: 8px` su `.sb-mat-tooltip` |
| **Radio ruoli** (`users-new-role`) | Viola tema / focus ring | Token MDC default | Override accent `var(--blue-20)` in `material-mdc-overrides.scss` |
| **Slider modal preview KB** | Thumb/ripple MDC troppo alto | `mat-slider` MDC 48px vs pill 26px | Host/slider 26px, ripple nascosti in componente |
| **Tabella KB** (`knowledge-base-table`) | Thead colonne troppo stretto vs AM14 | `table-layout: fixed` + `<colgroup>` comprimeva le colonne; padding da solo non basta — **non** MDC | `table-layout: auto` come AM14; larghezze su `th.kb-th-*`; `padding: 8px 12px 12px`; ellipsis Nome con `td.kb-name-col { max-width: 0 }` + `.kb-name-col-inner` |
| **Spinner** (`mat-spinner`, `mat-progress-spinner`) | Viola tema deeppurple | MDC `primary` ≠ blu dashboard | Baseline globale `--mdc-circular-progress-active-indicator-color` + `stroke: var(--blue-20)` in `material-mdc-overrides.scss`; eccezione rossa `*-runned-out` su quote home/navbar |
| **Datepicker / range** (`.td-date-range-picker`) | Toggle calendario viola; range selezione lavanda tema; **hover giorno** lavanda | Token `--mat-datepicker-*` deeppurple su overlay CDK; tema AM15 `_highlighted-cell` (palette 0.3) | Token `--mat-datepicker-calendar-date-*` + `.mat-calendar-body-selected` / `.mat-calendar-body-in-range` / **hover & focus** `.mat-calendar-body-cell:hover` → blu dashboard in `material-mdc-overrides.scss` |
| **Modale add namespace KB** (`modal-add-namespace`) | Input «Nome della Knowledge Base»: outline triplo/sovrapposto (pill rotta); mailto «Contattaci» hybrid con `projectId` undefined | `.custom-namespace-mat-form-field` applicava `border-radius` su **leading / notch / trailing** MDC separati; dialog `data` senza `projectId` | Rimossa classe pill → solo `.cc-mat-form-field` + baseline outline globale; rimosso blocco `.custom-namespace-mat-form-field` in `material-mdc-overrides.scss`; `presentModalAddNewNamespace()` passa `projectId` + `projectName` in `MatDialog` data |

**Nota:** la tabella KB (`knowledge-base-table`) è **Bootstrap** (`<table class="table">`), non `mat-table`. Il refactor `table.kb-table` (commit migrazione `7ed21cd64`) serve a ellipsis colonna Nome e icon button MDC; **non** usare `table-layout: fixed` + `<colgroup>` se si vuole lo spacing thead di AM14 — preferire `table-layout: auto` + larghezze sui `th`.

#### Pattern da ricordare (MDC)

1. **Colore testo bottoni:** impostare sempre `.mdc-button__label { color: … }` oltre a `color` sul `<button>`.
2. **Dialog actions:** evitare `> .mat-dialog-ok-btn` se i bottoni sono wrappati in `<div>` (pattern frequente con `*ngIf`).
3. **`mat-table`:** duplicare i selettori legacy **e** MDC (`.mat-mdc-header-row`, `.mdc-data-table__header-cell`, …) finché non si rimuovono i legacy.
4. **Override globali vs componente:** prima `material-mdc-overrides.scss`; stili layout tabella/modale specifici restano nello SCSS del componente con commento `// MDC: …`.

#### Codice morto / da verificare

| Voce | Stato |
|------|--------|
| `sidebar-user-details` `.mat-slide-toggle-bar/thumb` | **Rimosso** — nessun `<mat-slide-toggle>` nel template (sezione notification-sound commentata); non serve override MDC locale. Toggle sidebar/impostazioni → `material-mdc-overrides.scss` |
| `AssignReassignDialogComponent` | **Rimosso** — mai aperto con `MatDialog.open`; assign/reassign usa modale Bootstrap `#assign-reassign-modal` in `ws-requests-msgs` (tab custom `.assign-reassign-tabs`, non `mat-tab`) |
| `demo.scss` `#assign-reassign-modal .mat-tab-*` | **Rimosso** — regole legacy per tab Material in modale che non le usa più |
| `mat-list` / `MatListModule` | **Rimosso** da whitelist/regex; import orfano eliminato da `widget-set-up.module` e `project-edit-add.module` |
| `HomeKbModalComponent` | **Rimosso** — cartella + declarations; pulsante add KB in `home-kb` già commentato |
| `HomeKbModalComponent` template | — (eliminato) |

#### Pulizia opzionale — `bot-create` e residui tilebot (post-merge master)

**Stato:** residui rimossi sul branch A15 (cartelle/componenti morti + navigazioni `/tilebot/*` attive).

| Voce | Stato | Nota |
|------|--------|------|
| **`BotCreateComponent`** (`bots/bot-create/`) | **Tenuto** | Flusso **external bot** ancora in uso: App Store → `createExternalBot('external')` → route `project/:projectid/bots/create/:type` (`type=external`). Creazione tilebot/native passa da `CreateChatbotModal` / `goToCDS`, non da qui. |
| **`bot-type-select/`** | **Rimosso** | Cartella + import/`declarations` in `app.module`; route commentata eliminata da `app.routing.ts`. |
| **`goToOldBotDtls`** (`bots-list.component.ts`) | **Rimosso** | Flusso tilebot/tiledesk-ai → `goToCDS()` / `goToCDSVersion`. |
| **`onCloseModalAttacchBotToDept`** — branch `tilebot` | **Allineato** | Usa `goToCDSVersion` (come `goTo_EditBot`); anche `tiledesk-ai`. |
| **`router.navigate` → `/tilebot/*`** | **Rimosso / sostituito** | `app-store` `goToCreateBot` senza branch `tilebot/prebuilt`; route commentate tilebot eliminate da `app.routing.ts`. |
| **Check URL sidebar** `/bots/create/tilebot/blank` | **Aggiornato** | Ora match generico `/bots/create/` per `CREATE_BOT_ROUTE_IS_ACTIVE`. |
| **`CreateChatbotComponent`** (`bots/create-chatbot/`) | Ancora presente | Route `chatbot/create` non attiva; distinto da `CreateChatbotModal` in `bots-list` — eventuale rimozione futura. |
| **Asset mock tilebot** | **Rimosso** | `src/assets/bots/tilebot/`, `src/assets/mock-data/tilebot/` (non referenziati dall’app). |
| **`HomeKbModalComponent`** | **Rimosso** | Cartella + `app.module` / import in `home-kb`; pulsante add KB già commentato. |
| **Commenti PerfectScrollbar** | **Rimosso** | `app.component.ts`, `ws-requests-msgs`; attributo `fusePerfectScrollbar` in for-panel; import commentato in `app.module`. |

**Verifica post-pulizia:** smoke test App Store → creazione **external bot**; lista bot → apertura tilebot/tiledesk-ai → CDS esterno (`cdsBaseUrl`).

#### Residui MDC (bassa priorità, non bloccanti Fase 1)

| Voce | File / nota |
|------|-------------|
| `modal-upload-file` `.mat-tab-labels` | Opzionale: `.mat-mdc-tab-label-container { justify-content: center }` se tab non centrate (stile tab già da override globale) |
| `http-stats-dashboard` | `mat-table` dev tool — senza override MDC header (solo uso interno) |
| `mat-icon-button` legacy | Residui in `knowledge-base-table`, `knowledge-bases`, `ws-requests-msgs` (liste principali → `cards-table.scss`) |
| `tags-analytics` / `analytics.module` (vecchio) | Route legacy (`analytics/old`, `analytics/metrics/*`); date range `.td-date-range-picker--analytics` ancora nel codice ma **non** nel flusso principale — verificare solo se si mantiene la route old |

#### Checklist visiva Material (Fase 1, oltre smoke funzionale)

- [X] Home: menu dashlet (tune) — checkbox blu `var(--blue-20)`, label `letter-spacing` normale
- [X] Home: quota banner — tre spinner 50px con % centrata
- [X] Navbar: menu utilizzo quote — spinner allineati come home
- [X] Modale nome Ai agent / create chatbot — outline, label float, focus blu (`create-chatbot-modal`: Create AI agent / ChatbotName; `modal-chatbot-name` in KB: `ai-agent-name-mat-form-field` - spesso aperta da `Create your AI Agent with one click`)
- [X] KB **pagina** — switch Contenuti / Domande (`.kb-main-tabs`, `.kb-questions-subtabs` in `knowledge-bases.component.html`; CSS custom, non `mat-tab`)
- [] Date range picker — `.td-date-range-picker` (vedi elenco smoke sotto): formato IT (`td-date-formats.ts`); toggle calendario aperto, range selezione e **hover giorno** blu dashboard; clear; bordo errore se range incompleto
- [X] Dialog: bottoni Annulla/Salva arrotondati e colori dashboard
- [] Analytics — `analytics-new.component.html`: iframe embed carica, stati loading/errore; `mat-spinner` blu (override globale spinner)
- [X] KB **tabella voci** (`knowledge-base-table`, tab Contenuti) — thead come AM14, ellipsis colonna Nome, icon button menu ⋮
- [X] KB: modale **Import file** (`modal-upload-file`) — tab Carica/Da URL; import da URL; toggle contesto situato e regex chunking; se upload file fallisce: messaggio errore + link **Sfoglia** che riporta alla drop zone (non retry automatico); bottoni Annulla/Indicizza e padding dialog
- [X] KB: modale **add namespace** (`modal-add-namespace`) — `mat-form-field` outline Nome KB (no bordi doppi MDC); card Standard/Ibrida; link Contact us hybrid con project id nel subject mailto
- [X] KB: modale **regex whitelist** (widget) e **domini consentiti** (progetto) — liste readonly, slash, cestino
- [] Dialog upload CSV broadcast: “Continue” bianco su sfondo blu dopo caricamento contatti
- [] Automation create: tabella anteprima CSV (`mat-table`) — header compatto come AM14
- [] Liste Users/Bots/Groups: icon button azioni dimensione AM14
- [] Modale distribuzione carico gruppi — `%` prima di ▲▼
- [] Tooltip sidebar/settings — colori e font come pre-MDC
- [] KB: modale **AI Settings** (`modal-preview-settings`) — slider Max Tokens / Temperature / Chunk limit / Re-ranking: thumb sulla track (non sopra i min/max `.action-wait-range`), gap label↔track come AM14; override in `material-mdc-overrides.scss` (`.action-wait-slider` / `.mdc-slider` margin metà knob)
- [] Slide toggle (sidebar, impostazioni) — blu/grigio AM14, non viola tema
- [] **Data Tables** — focus cella full-height; add row focus stabile; modale crea tabella (input/select 36px, icona tipo allineata, close centrato)

#### Gate chiusura Fase 1 (cosa resta)

| Voce | Serve ancora? | Stato repo |
|------|----------------|------------|
| `ng update` core/cli/Material **15** + peer (tabella sopra) | Sì, se non già committato | Presumibilmente fatto (`@angular/core` **15.2.x**, Material **15.2.9**) |
| **`zone.js` 0.11 → 0.12+** | **No come blocco** | `package.json`: `zone.js` **^0.11.4** (lock **0.11.8**). Peer Angular 15.2 accetta `~0.11.4 \|\| ~0.12 \|\| ~0.13` — **0.11 va bene**. Bump opzionale a `~0.12.0` o `~0.13.0` prima del 16 (igiene), non prerequisito se `ng build` è ok |
| **`ng build --configuration=production`** | Sì (gate) | Eseguire dopo ogni batch di fix (es. MDC); non è un “prossimo step” una tantum se già verde |
| **Smoke test** + checklist visiva Material sopra | Sì (gate) | Validazione manuale prima di considerare Fase 1 chiusa |
| Override MDC | In corso / manutenzione | Nuovi stili solo in `material-mdc-overrides.scss` |

**Fase 1 si considera chiusa quando:** build prod ok, smoke test + checklist Material verdi, working tree committato. Il bump `zone.js` può slittare al passo **15 → 16** se non ci sono warning in console.

---

## Fase 2 — Angular 15 → 16

**Guide:** https://update.angular.io/?v=15.0-16.0

**Stato (23/12/2026):** aggiornamento tecnico eseguito, senza `--force` / `--legacy-peer-deps`. Resta lo smoke test manuale.

### Versioni

| Pacchetto | Prima | Dopo |
|-----------|-------|------|
| `@angular/*` (framework, compiler-cli, language-service) | 15.2.10 | **16.2.12** |
| `@angular/cli`, `@angular-devkit/build-angular` | 15.2.11 | **16.2.16** |
| `@angular/material`, `cdk`, `material-moment-adapter` | 15.2.9 | **16.2.14** |
| `typescript` | 4.8.4 | **5.1.6** |
| `zone.js` | 0.11.8 | **0.13.3** |
| `@ng-select/ng-select` | 10.0.4 | **11.2.0** |
| `angular-shepherd` | 15.0.0 | **16.0.0** |
| `@ncstate/sat-popover` | 10.1.0 | **10.3.2** (pin) |
| `@angular-eslint/*` | 15.2.1 | **16.3.1** |
| `karma-coverage-istanbul-reporter` | assente | **3.0.3** (richiesto da `karma.conf.js`: senza, `ng test` non partiva) |

**`sat-popover`:** non usare la 11.0.0. Non dichiara peer, ma è compilata con Angular 17.1 e rinomina `SatPopover` / `SatPopoverAnchor` in `SatPopoverComponent` / `SatPopoverAnchorDirective`. La 10.3.2 è compilata con Angular 16.2.6 e mantiene gli stessi export.

**Librerie mantenute (compatibili, Ivy):** `@ngx-translate/core` 14 e `http-loader` 7, `@sweetalert2/ngx-sweetalert2` 12.3, `ngx-toastr` 16.2, `ng-apexcharts` 1.7, `ngx-color-picker` 12, `ngx-logger` 5, `ngx-moment` 6, `@ctrl/ngx-emoji-mart` 7.1. `@typescript-eslint` 5.62 supporta TypeScript < 5.2.

### File modificati

- `src/polyfills.ts` → `zone.js`; `src/test.ts` → `zone.js/testing`
- `Dockerfile` → `node:18-slim` + `npm ci --ignore-scripts` + `NODE_OPTIONS=--max_old_space_size=4096` (verificata build immagine Docker `exit 0`)
- `src/assets/css/material-mdc-overrides.scss`: override Material 16 (`mat-expansion-panel` senza ombra di elevazione, `.mat-mdc-icon-button.mat-primary` e `.mdc-switch--selected` su `var(--kb-accent)`) + fix UI/tipografia emersi nello smoke test (`aab9e0dfd`)
- `package.json`: `--prod` → `--configuration production` (`build2`, `pwa`); tolto `--` di troppo da `build`
- Nessuna modifica a componenti, servizi, routing, template, `angular.json` o `tsconfig`. La migration che rimuove `CanActivate` / `CanDeactivate` non è stata applicata: in 16 le interfacce esistono ancora.

### Verifiche

| Verifica | Angular 15 | Angular 16 |
|----------|------------|------------|
| Build `production` / `pre` | ok | ok |
| Bundle iniziale | 7.06 MB | 7.04 MB |
| `ng test` | 291 falliti su 1043 | 286 falliti su 1043, **nessuno nuovo** |
| `ng lint` | 2657 errori | 2657 errori |
| Build Docker (`node:18-slim`) | — | **ok** (`tiledesk-dashboard:a16-test`, `exit 0`) |

### Problemi aperti

- Smoke test manuale con login (checklist in fondo) in corso.
- Test falliti preesistenti: quasi tutti provider mancanti negli spec (`NullInjectorError`).
- Script `pwa`: `sw-precache` e `precache-config.js` non sono nel repo.
- `core-js` è usato in `polyfills.ts` ma arriva solo tramite Firebase 7: dichiararlo o togliere i polyfill prima di migrare Firebase.

### Base di test prima di Angular 17

Dettagli completi in [test-regressione.md](test-regressione.md). In sintesi:

- `npm run test:ci` (headless): **852 passati, 0 falliti, 11 saltati**; `npm run test:executions` invariata a **512/512**. I 274 spec scaffold mai completati (`should create` senza provider) sono esclusi in `angular.json` (`test.options.exclude`), nessuno eliminato; `npm run test:legacy` li include e fallisce come previsto.
- Corretti nel working tree (non ancora committati) i difetti **BUG-01…BUG-10**, ognuno con test dedicato, più la data `HOME_DASHLET_FILTER_OFF_FROM` resa UTC in `util.ts`. I più rilevanti: BUG-02 (`AuthGuard`: pagine pubbliche rivalutate a ogni navigazione), BUG-03 (`ProjectProfileGuard`: stato azzerato a ogni controllo), BUG-09 (`FaqKbService`: configurazione letta prima del progetto), BUG-10 (`RoleGuard`: senza sessione non sovrascrive il redirect al login). BUG-04, BUG-07 e BUG-08 sono latenti (nessun impatto in produzione oggi).
- Smoke test Playwright eseguito in `e2e-smoke/` il 24/12/2026 (6 test, sole letture `GET`/`HEAD`/`OPTIONS`, tracker bloccati): **5 passati, 1 saltato** (Executions: lista vuota per CORS da `localhost` verso l'API di produzione), 0 falliti; report in `e2e-smoke/.results/issues.md`. Le regressioni visive/CSS (non intercettabili dai test automatici) restano coperte dalla checklist manuale in fondo a questo documento, da fare sul proprio `ng serve`.

**Gate Fase 2:** build ok; restano smoke test, lazy routes e dialog Material.

---

## Fase 3 — Angular 16 → 17

**Guide:** https://update.angular.io/?v=16.0-17.0

### Cambiamenti spesso critici

| Area | Azione |
|------|--------|
| **RxJS** | 6 → **7** (`rxjs-compat` temporaneo se serve), fix import da `rxjs/operators` |
| **TypeScript** | Salto richiesto (es. 5.2+) |
| **Control flow** | Opzionale: `@if` / `@for` gradualmente |
| **Firebase** | Pianificare inizio migrazione **v7 → modular v9+** (track dedicato, può slippare ma non oltre il 18) |

### Librerie da verificare (peer dependencies)

- `@ngx-translate/core` / `http-loader`
- `ng-apexcharts` + `apexcharts`
- `chart.js` **2.9** (molto vecchio) → valutare Chart.js 3/4 o solo Apex
- ~~`ngx-mat-timepicker`~~ (rimosso), `ngx-color-picker`
- ~~`angular-cc-library`~~ (rimossa), ~~`@ng-select/ng-select`~~ (10.x in Fase 1)
- `keycloak-js` 21

**Gate Fase 3:** build + test auth Firebase + WS + pagamenti se presenti.

---

## Fase 4 — Angular 17 → 18

**Guide:** https://update.angular.io/?v=17.0-18.0

- `ng update` core/cli/material
- Eventuale adozione **esbuild builder** / application builder se non già default (verificare `angular.json`)
- Continuare Firebase modular se non completato
- `zone.js` versione richiesta da Angular 18

**Gate Fase 4:** performance build accettabile, bundle size monitorato.

---

## Fase 5 — Angular 18 → 19 (target)

**Guide:** https://update.angular.io/?v=18.0-19.0

- Arrivare almeno a **19.2.16+** (o ultima patch consigliata) per advisory SSRF/XSS/XSRF segnalate in audit
- Confermare **nessun** `@angular/platform-server` se non serve SSR
- `npm audit` rianalisi: distinguere runtime vs devDependencies

**Gate finale:** produzione su 19.x, pen test / audit accettabile, documentazione versioni fissate.

---

## Track parallelo A — Firebase 7 → attuale

**Impatto:** alto (auth, messaging, molti servizi).

| Step | Descrizione |
|------|-------------|
| A1 | Inventario import `firebase` / `firebase/app` nel codice |
| A2 | Migrazione a **modular API** (`firebase/app`, `getAuth`, …) |
| A3 | Aggiornare regole SDK e test login / reset password / FCM se usato |
| A4 | Allineare `@angular/fire` solo se si decide di adottarlo (opzionale) |

**Suggerimento:** dedicare 1–2 sprint tra Fase 3 e 4, non mescolare con il primo `ng update` al 15.

---

## Track parallelo B — UI e CSS legacy

| Elemento | Strategia verso il 19 |
|----------|------------------------|
| `material-dashboard.scss` | Mantenere finché serve; ridurre import inutili |
| **`material-mdc-overrides.scss`** | **Attivo (Fase 1):** allineamento visivo Material 15 MDC; `cards-table.scss` per icon button liste; aggiornare a ogni major Material se cambiano token/DOM |
| `label-floating` + `MaterialDesignInitService` | OK fino al 19; sostituire gradualmente con `mat-form-field` |
| Checkbox/radio `.checkbox` / `.radio` | Direttiva OK; `mat-checkbox` / `mat-radio` MDC stilati in override globale dove usati |
| Bootstrap 5 JS (dropdown) | In uso con `data-bs-toggle="dropdown"`; tenere fino al 19 o migrare a `ng-bootstrap` / menu Material |
| ~~`data-toggle` residui~~ | **Fatto** in app; opzionale ripulire `documentation/` |

---

## Track parallelo C — perfect-scrollbar

**Stato:** rimosso (npm + `PerfectScrollbarTdDirective` + scroll CSS nativo). Commenti PS e attributo `fusePerfectScrollbar` (for-panel) rimossi.

| Opzione | Stato |
|---------|--------|
| Rimozione + CSS `overflow: auto` | **Fatto** |
| Bump 1.1 → 1.5 | Non applicabile |
| Mantenere fino al 19 | Abbandonato |
| Commenti / attributo legacy | **Fatto** — `app.component.ts`, `ws-requests-msgs`, for-panel HTML, `app.module` |

---

## Tabella dipendenze — rischio per Angular 19

| Pacchetto | Versione attuale | Rischio 19 | Nota |
|-----------|------------------|------------|------|
| `@angular/*` | **16.2.12** (core) / **16.2.14** (Material/CDK) | — | Catena verso 19 |
| `rxjs` | 6.5 | Alto | → 7 verso 17 |
| `typescript` | **5.1.6** | Alto | Seguire ogni step |
| `firebase` | 7.24 | **Molto alto** | Modular SDK |
| `zone.js` | **0.13.3** | Basso | 0.14 al passo Angular 17 |
| `@ng-select/ng-select` | **11.2.0** | Basso | v12 = Angular 17 |
| ~~`angular-cc-library`~~ | 3.1.0 | — | **Rimosso** prima di Angular 16 |
| `angular-shepherd` | **16.0.0** | Basso | Seguire la major Angular |
| `ngx-toastr` | **16.2** | Basso | Allineato Angular 15 |
| `apexcharts` | **3.54** | Medio | Tenuto con `ng-apexcharts@1.7`; v4 con wrapper più nuovi |
| ~~`ng-image-slider`~~ | 7.0.0 | — | **Rimosso** (nessun uso residuo) |
| `chart.js` | 2.9 | Medio | Obsoleto |
| `ng-apexcharts` | 1.7 | Medio | |
| `@ncstate/sat-popover` | **10.3.2** (pin) | Medio | 12.x per Angular 17: classi rinominate |
| `protractor` | 5 | Alto (dev) | Sostituire |
| ~~`tslint`~~ | 6 | — | **Rimosso** → `@angular-eslint@15.2.1` + `eslint@8` |
| `perfect-scrollbar` | 1.1 | Basso* | *Rimuovere, non portare |
| ~~`scrollto-with-animation`~~ | 3.0.4 | — | **Rimosso**; `scroll-element.util.ts` |
| ~~`sweetalert`~~ | 2.1.2 | — | **Rimosso**; solo `sweetalert2` |
| `sweetalert2` | 11.10 | Basso | `Swal.fire` / `require('sweetalert2')` nel codice |
| ~~`ngx-skeleton-loader`~~ | 6.0 | — | **Rimosso** |
| `bootstrap` | 5.3 | Basso | Solo CSS/JS dropdown |
| `@angular/platform-server` | 14.2 | N/A | Rimuovere se inutile |
| `express` in dependencies | 4.17 | Basso | Strano in SPA; verificare uso |

---

## Checklist smoke test (ogni fase)

Ripetere dopo **ogni** major:

- [] Login / signup / reset password
- [] Lista e dettaglio richieste (WS), messaggi, assegnazione
- [] Lista richieste: apri conversazione → indietro → scroll animato alla posizione precedente (tab servite / non servite)
- [] Chatbot tilebot: da lista/dettaglio → apertura **CDS esterno** (`cdsBaseUrl`), non route `/tilebot/...` in-dashboard
- [] External bot: creazione App Store → `bots/create/external` (`BotCreateComponent`); modifica dettagli su `bots/:faqkbid/:type` (`FaqComponent`: nome, URL webhook, avatar, salva) — **non** più intenti in-dashboard (`faq-edit-add` / `faq-test` rimossi; intenti tilebot → CDS esterno)
- [] Knowledge Base: crea URL, dettaglio, refresh rate select, scrape settings; modale **nuovo namespace** (`modal-add-namespace`) — input outline «Nome della Knowledge Base» (no bordi doppi); link **Contattaci** hybrid (mailto con project id)
- [] Knowledge Base / AI settings (`modal-preview-settings`): checkbox `.checkbox` (markup BMD via `CheckboxMaterialMarkupDirective`); slider Max Tokens / Temperature / Chunk limit / Re-ranking (thumb sulla track, gap label↔track)
- [] Widget set-up: radio reply time, Advanced extensions
- [] Contatti: dropdown ricerca avanzata
- [] Notifiche toast
- [] Navbar: dropdown progetti / trial (se il progetto è type:free, c’è il dropdown #trial-days-indicator / #navbarTrialDropdown: cerchio di progresso con i giorni rimasti (o trial scaduto) e CTA tipo upgrade/pricing.)
- [] Preview email notifiche (iframe)
- [] Analytics — iframe nuove analytics (`analytics-new`, route `project/:projectid/analytics`); legacy Apex/date range solo su `analytics/old` e metriche
- [] **Date range** (`.td-date-range-picker` + override MDC in `material-mdc-overrides.scss`; formato IT `td-date-formats.ts`)
  - [] **Attività** (`activities-new`) — filtro Date range in pagina: apri calendario (click campo / toggle), seleziona start–end, hover giorno blu (non viola tema), clear, filtro lista aggiorna
  - [] **Attività — modale chart lista** (`activities-list-chart-modal`) — date range in dialog: range valido / limite giorni, clear, Apply; calendario overlay sopra il dialog
  - [] **Attività — modale chart teammate** (`teammate-activities-chart-modal`) — stesso pattern della modale chart lista
  - [] **Storico conversazioni** (`history-and-nort-convs`) — Date range nella filter bar: apri, range, clear, lista aggiorna; stile allineato ad Attività
  - [] Su tutti: toggle calendario attivo blu `var(--blue-20)`; range selezionato / in-range / hover cella blu dashboard (non lavanda deeppurple)
- [] Impostazioni progetto / dipartimenti
  **/project/:id/project-settings/...)**
  Apri Settings → Project e scorri le tab principali:
  - [] General — nome progetto, salva, toast ok
  - [] Security / Advanced — se c’è domini consentiti / whitelist URL: lista, aggiungi, cestino (stesso pattern della regex widget)
  - [] una tab a campione tra Notifications / Smart assignment / Banned — pagina carica, salva senza errori
  - [] Eventuali modali SweetAlert2 (Swal.fire, non più swal jQuery) aprono e chiudono bene
  **project/:id/departments**
  - [] Lista dipartimenti carica
  - [] Crea / modifica dipartimento — form, salva
  - [] Se usate: modali distribuzione carico (gruppi / %) — layout ok (MDC, % prima di ▲▼)
  - [] Torna alla lista senza errori console
- [] **Material MDC:** home dashlet menu (checkbox + letter-spacing), quota spinner home/navbar
- [] **Material MDC:** dialog KB/bot (outline, bottoni ok/close), modale add namespace (`modal-add-namespace` input Nome KB), analytics-new iframe + spinner, tooltip — date range: vedi blocco **Date range** sopra
- [] **Material MDC:** tooltip sidebar (`sb-mat-tooltip` fuori dalla barra, angoli arrotondati), menu support (`.menuElementSupport`)
- [] **Material MDC:** upload CSV automation (Continue), anteprima `mat-table` broadcast
- [] **Data Tables** (`appdashboard-data-tables` / `appdashboard-create-table-modal`)
  - [] Focus cella: bordo blu riempie tutta la `td` (no gap sopra/sotto vs A14; `:focus-within` su `.dt-data-cell`)
  - [] Aggiungi riga: focus resta sulla prima cella della nuova riga (no flash; `trackBy` su `localId`)
  - [] Modale crea tabella: input + select Tipo altezza **36px**
  - [] Modale crea tabella: icona tipo allineata al testo nella select
  - [] Modale crea tabella: icona close centrata nel pulsante rimuovi colonna
- [] Build production + deploy ambiente test

---

## Ordine consigliato (timeline indicativa)

```text
Sprint 0   Fase 0 (pulizia legacy, platform-server, PS, native-bot/tilebot/CDS in-app, FAQ test, navbar-for-panel, data-bs-toggle, notification-email) — residui opz.: docs `tutorial-components.html`, commenti PS in 2 file TS
Sprint 1–2 Fase 1 (Angular 15) + ESLint
Sprint 3   Fase 2 (Angular 16)
Sprint 4–5 Fase 3 (Angular 17) + RxJS 7
Sprint 6–8 Track Firebase (parallelo o serializzato)
Sprint 9   Fase 4 (Angular 18)
Sprint 10  Fase 5 (Angular 19) + patch sicurezza
Sprint 11  Hardening audit, rimozione dead code, doc operativa
```

Durata reale dipende da dimensione team e regressione automatica (oggi limitata da Protractor/TSLint vecchi).

---

## Criteri di “done” sul 19

1. `@angular/core` e pacchetti `@angular/*` su **19.x** ultima patch stabile del team.
2. Nessuna dipendenza runtime su jQuery, `bootstrap-material-design`, script `material.min.js`.
3. `ng build` production senza errori; budget bundle accettato.
4. Smoke test checklist verde su staging.
5. Audit: nessuna CVE **high** aperta su pacchetti Angular runtime (o eccezioni documentate).
6. Piano successivo opzionale: riduzione `material-dashboard.scss`, Firebase stabilizzato, E2E moderno.
   - `WsRequestsService` (`src/app/services/websocket/ws-requests.service.ts`): essendo un singleton di `AppModule`, al logout non va distrutto con `ngOnDestroy()`, ma quando `auth.user_bs` emette `null` conviene azzerare lo stato in memoria (`wsRequestsList = []`, `wsRequestsList$.next([])`, `TOKEN = null`, `currentUserID = null`, `project_id = null`, `clearTimeout(this.timeout)`) per evitare residui di sessione tra logout e successivo login nella stessa scheda.
   - **TODO cache `GET /:projectId/faq_kb`:** `FaqKbService.getFaqKbByProjectId()` non ha cache e in Home viene chiamata 4 volte per lo stesso progetto (da `HomeComponent.ngOnInit()` via `usersService.getBotsByProjectIdAndSaveInStorage()`, da `HomeComponent`, da `HomeQuickCardsComponent` e da `HomeKbComponent`/`AuthGuard`). Aggiungere cache per progetto (es. `shareReplay(1)` + invalidazione al cambio progetto e a creazione/modifica/eliminazione bot) per passare da 4 chiamate a 1.
   - **TODO migrare `RoleGuard` → `RoleService`:** portare tutte le rotte sulle verifiche di `RoleService.checkRoleForCurrentProject(calledby)` (che è nato come ripiego: gestiva i ruoli predefiniti `owner`/`admin`/`agent`, e solo poi è stato esteso ai permessi dei ruoli custom via `rolePermissions`), così da eliminare `RoleGuard` anche dalle 13 rotte residue in `app.routing.ts` (pricing/payments, notification-email, smtp-settings, knowledge-bases-pre, bots*). Resta però una soluzione imperativa nei componenti: obiettivo successivo è arrivare alla versione di Angular che permetta una gestione dichiarativa dei custom roles in `app.routing` (guard sui dati/permessi della rotta, non più sui soli nomi di ruolo predefinito), perché oggi `RoleGuard` legge solo `next.data[0].roles` e non può esprimere i permessi custom.

---

## Riferimenti

- [Angular Update Guide](https://update.angular.io/)
- [Angular Versioning and Releases](https://angular.dev/reference/releases)
- [Material Dashboard SCSS locale](src/assets/sass/material-dashboard.scss)
- **Override Material 15 MDC:** [src/assets/css/material-mdc-overrides.scss](src/assets/css/material-mdc-overrides.scss), [cards-table.scss](src/assets/css/cards-table.scss), [navbar-quotas-usage-menu.scss](src/assets/css/navbar-quotas-usage-menu.scss)
- **Date formats:** [src/app/core/td-date-formats.ts](src/app/core/td-date-formats.ts)
- Servizi sostitutivi legacy: `MaterialDesignInitService`, `CheckboxMaterialMarkupDirective`, `DashboardToastrService`
- Scroll animato lista richieste: `src/app/utils/scroll-element.util.ts` (`scrollElementWithAnimation`)

---

*Documento aggiornato in base allo stato repo: Fase 0 legacy cleanup; **Fase 1** — Angular 15.2.x, peer dependency (`ng-select` 10, `angular-shepherd` 15, `apexcharts` 3.x, `ngx-toastr` 16, `sat-popover` 10.1.0; `angular-cc-library` e `ng-image-slider` rimosse), **override UI Material 15 MDC** (`material-mdc-overrides.scss`, `cards-table.scss`, rimozione `MatSnackBar`, fix modali whitelist/regex/widget, sidebar menu+tooltip, rimozione `AssignReassignDialogComponent`, `modal-upload-file` KB, analytics principale via **iframe** `analytics-new`, § Material 15 — componenti MDC); **Fase 2** — prerequisiti e peer per Angular 16. Aggiornare le versioni esatte con `update.angular.io` prima di ogni step; a ogni `ng update` Material rivedere token/DOM MDC.*
