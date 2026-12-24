# Suite di regressione

Base di confronto per il passaggio ad Angular 17. Misure prese su Angular 16.2 / RxJS 6.6.7.

## Comandi

| Comando | Cosa esegue |
|---|---|
| `npm run test:ci` | Suite di regressione, headless. **È il comando da lanciare prima e dopo ogni salto di versione.** |
| `npm run test:executions` | Solo Executions (512 test) |
| `npm run test:legacy` | Tutto, compresi i 274 scaffold esclusi: fallisce, è previsto |
| `npm test` | Suite di regressione in modalità watch |
| `npm run smoke` | Smoke test nel browser, in sola lettura (vedi sotto) |

Atteso da `test:ci`: **0 falliti, 852 passati, 11 saltati** (8 scaffold già sospesi, 3 in `app.component`). Durata: circa 9 minuti.

## Test aggiunti o riscritti

Nessuna chiamata di rete reale: `HttpTestingController` e servizi finti (`src/app/testing/service-mocks.testing.ts`).

| Area | Spec |
|---|---|
| Accesso | `core/auth.guard`, `core/role.guard`, `core/project-profile.guard` |
| Interceptor | `services/interceptor/log-requests.interceptor` |
| Ruoli e progetti | `services/roles.service`, `services/project.service` |
| Conversazioni | `services/websocket/ws-requests.service` |
| Knowledge Base e bot | `services/knowledge-base.service`, `services/faq-kb.service` |
| Analytics e RxJS | `services/analytics-embed.service`, `home-kb-analytics` (marble test) |
| Timer e listener | `network-offline`, `http-stats-dashboard` |

Aggiornati perché obsoleti (l'applicazione era corretta):

- `executions-retention`, `executions-stop-notice`: l'esito del salvataggio ora è una notifica toast (`364547311`).
- `executions-retention`: il testo in sola lettura cita anche l'amministratore (`a8f1df8e3`).

## Difetti applicativi corretti

Ognuno ha un test con lo stesso codice.

| Codice | Difetto | Correzione |
|---|---|---|
| - | La data `HOME_DASHLET_FILTER_OFF_FROM` cambiava con il fuso del browser | Ora è UTC |
| BUG-01 | `AuthGuard` non restituiva `false` a chi non è autenticato | Restituisce `false` |
| BUG-02 | `AuthGuard` valutava le pagine pubbliche solo all'avvio: partendo da un link di invito, quelle protette restavano aperte | Valutate a ogni navigazione, sull'URL richiesto |
| BUG-03 | `ProjectProfileGuard`: con un piano sconosciuto valeva la risposta del progetto precedente | Azzerata a ogni controllo |
| BUG-04 | `WsRequestsService.ngOnDestroy` lanciava un errore | Sottoscrizioni raccolte e chiuse |
| BUG-05 | Una conversazione archiviata assente dalla lista compariva per un istante | Ignorata |
| BUG-06 | Richieste ancora attive dopo la distruzione in `home-kb-analytics`, `home-flow`, `home-pickup-flow` (test solo sul primo) | `takeUntil` in fondo alla `pipe` |
| BUG-07 | `network-offline` non rimuoveva i listener | `ngOnDestroy` |
| BUG-08 | `http-stats-dashboard` non fermava il timer | `ngOnDestroy` |
| BUG-09 | `FaqKbService` creato a progetto già selezionato costruiva URL `undefined…` | Configurazione letta prima del progetto |
| BUG-10 | Senza sessione, le pagine con `RoleGuard` mostravano "Unauthorized access" invece del login | `RoleGuard` lascia il redirect ad `AuthGuard` |

## Difetti aperti

Letti nel codice, senza test:

- `contact-details`, `loadWATemplatesIfNeeded`: controllo ogni 100 ms senza fine se i template falliscono o sono vuoti.
- `OpenaiService.askGptStream`: la cancellazione non interrompe la `fetch`.
- `AuthService.signOut`: errore se il segmento dell'URL non inizia con una cifra.

## Scaffold esclusi

274 file, elencati uno per uno in `angular.json` (`test.options.exclude`). Nessuno è stato eliminato.

Ognuno contiene il solo test "should create" generato da Angular CLI, mai completato con le dipendenze: fallisce prima di creare il componente, quindi non segnala regressioni. Le cause sono provider mancanti, pipe `translate` non dichiarata e input non valorizzati.

Vengono comunque compilati. Quando se ne completa uno, va tolto dall'elenco.

## Non coperto

- `PendingChangesGuard`, attesa dei permessi nella lista conversazioni, cache di utenti e reparti, streaming `OpenaiService`, `AuthService`.
- Aspetto grafico: resta la checklist manuale in `migrazione-angular-15-19.md`.

## Smoke test nel browser (Playwright)

Sei test in `e2e-smoke/` sulle interazioni che un salto di Angular/Material rompe più facilmente: menu, dialog, `ng-select`, popover, datepicker, tab, slide toggle, tooltip.

1. Copiare `e2e-smoke/.env.sample` in `e2e-smoke/.env` e scrivere l'id di un progetto di test.
2. `npm run smoke:login`: si apre Chrome, si accede a mano con email e password (la pagina ha un reCAPTCHA). La sessione resta in `e2e-smoke/.auth`; nessuna password viene salvata. Da ripetere quando scade.
3. `npm run smoke`.

Il risultato è `e2e-smoke/.results/issues.md`: in testa **i file da controllare a mano**, poi per ogni test errori JavaScript, errori HTTP e scritture bloccate. `PARTIAL` indica un test che non ha trovato i dati necessari.

- **Usa `src/environments/environment.ts`**, che può puntare alla produzione. Per questo ogni richiesta HTTP diversa dalla lettura viene fermata nel browser. Il blocco non copre i messaggi WebSocket.
- Una pagina che carica i dati con una `POST` può risultare incompleta: la chiamata compare tra le scritture bloccate.
- Statistiche e script di marketing sono bloccati, così i test non risultano come visite reali.
- Un server dedicato parte sulla porta 4287. Ogni test impiega circa un minuto, quasi tutto di caricamento.
