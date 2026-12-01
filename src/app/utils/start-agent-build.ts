import { Observable, NEVER } from 'rxjs';
import { take, takeUntil, tap } from 'rxjs/operators';
import type { FaqKbService } from 'app/services/faq-kb.service';
import type { DepartmentService } from 'app/services/department.service';
import type { BotLocalDbService } from 'app/services/bot-local-db.service';
import type { AgentPromptsService, AgentPromptSource } from 'app/services/agent-prompts.service';
import { AgentPromptAttachment, provisionalAgentName, saveAgentPrompt } from './agent-from-prompt.util';
import { hookFirstFlowToDefaultDepartment } from './hook-first-flow-to-default-dept.util';

/** Creating an agent from a description and handing it to the Design Studio's flow builder.
 *  Shared by the Home prompt box and the dashboard assistant's `start_agent_build` tool. */
export interface StartAgentBuildDeps {
  projectId: string;
  /** The session token (`JWT ...`), for saving the prompt. */
  token: string | undefined;
  /** The language every message of the new flow is written in. */
  language: string;
  faqKbService: Pick<FaqKbService, 'createChatbotFromScratch' | 'getFaqKbByProjectId'>;
  departmentService: DepartmentService;
  botLocalDbService: Pick<BotLocalDbService, 'saveBotsInStorage'>;
  agentPromptsService: Pick<AgentPromptsService, 'save'>;
  /** Opens the new agent in the Design Studio. */
  openEditor: (faqKb: any) => void;
  /** Emits when the caller goes away: the build stops where it is and resolves null. */
  until$?: Observable<unknown>;
}

export interface StartAgentBuildOptions {
  /** Defaults to a provisional name taken from the prompt. */
  chatbotName?: string;
  subtype?: string;
  /** The name was not asked for: the Design Studio may replace it with the conversation's title. */
  provisionalName?: boolean;
  attachments?: AgentPromptAttachment[];
  /** Read when the prompt is about to be saved (Home also resets its own state there). */
  promptOrigin?: () => { source: AgentPromptSource; originUrl: string | null };
}

export type StartAgentBuildErrorCode = 'no_bot' | 'create_failed';

export class StartAgentBuildError extends Error {
  constructor(public code: StartAgentBuildErrorCode, public cause?: unknown) {
    super(code === 'no_bot' ? 'The chatbot was created without an id.' : 'The chatbot could not be created.');
    Object.setPrototypeOf(this, StartAgentBuildError.prototype);
    this.name = 'StartAgentBuildError';
  }
}

const CANCELLED = Symbol('cancelled');

/** The first value of `source$`; undefined when it completes without one; CANCELLED when
 *  `until$` fires first. */
function firstOrCancelled<T>(source$: Observable<T>, until$: Observable<unknown>): Promise<T | undefined | typeof CANCELLED> {
  return new Promise((resolve, reject) => {
    let cancelled = false;
    source$.pipe(take(1), takeUntil(until$.pipe(tap(() => { cancelled = true; })))).subscribe({
      next: value => resolve(value),
      error: reject,
      complete: () => resolve(cancelled ? CANCELLED : undefined)
    });
  });
}

/** The chatbot cap of the plan: null/undefined is no cap (or not resolved yet), so creation is allowed. */
export function withinChatbotLimit(chatbotCount: number, chatBotLimit: number | null | undefined): boolean {
  if (chatBotLimit || chatBotLimit === 0) {
    return chatbotCount < chatBotLimit;
  }
  return true;
}

/** Creates a chatbot and opens it in the Design Studio; with a prompt, the flow builder starts
 *  from it (the prompt is left for the studio and saved with the agent first).
 *
 *  Resolves the new bot's id, or null when `until$` fired first. Rejects with a
 *  StartAgentBuildError when the chatbot could not be created. */
export async function startAgentBuild(
  prompt: string,
  deps: StartAgentBuildDeps,
  options: StartAgentBuildOptions = {}
): Promise<{ botId: string } | null> {
  const until$ = deps.until$ || NEVER;
  const normalizedPrompt = (prompt || '').trim();
  const subtype = options.subtype || 'chatbot';
  const chatbotName = options.chatbotName || provisionalAgentName(normalizedPrompt);
  const attachments = Array.isArray(options.attachments)
    ? options.attachments.filter((a) => a && a.url && a.name)
    : [];

  let faqKb: any;
  try {
    faqKb = await firstOrCancelled(
      deps.faqKbService.createChatbotFromScratch(chatbotName, 'tilebot', subtype, deps.language), until$);
  } catch (error) {
    throw new StartAgentBuildError('create_failed', error);
  }
  if (faqKb === CANCELLED) { return null; }
  if (!faqKb?._id) { throw new StartAgentBuildError('no_bot'); }

  deps.botLocalDbService.saveBotsInStorage(faqKb._id, faqKb);
  hookFirstFlowToDefaultDepartment(deps.faqKbService as FaqKbService, deps.departmentService, faqKb._id, subtype);

  // No prompt: a blank agent, no hand-off to the flow builder.
  if (!normalizedPrompt) {
    deps.openEditor(faqKb);
    return { botId: faqKb._id };
  }

  saveAgentPrompt({
    botId: faqKb._id,
    prompt: normalizedPrompt,
    language: deps.language,
    createdAt: Date.now(),
    ...(options.provisionalName ? { provisionalName: faqKb.name || chatbotName } : {}),
    ...(attachments.length ? { attachments } : {}),
  });
  // The prompt is saved with its agent before leaving the page (the editor opens in the same
  // tab); the save never fails and has a time limit, so the agent always opens.
  const { source, originUrl } = options.promptOrigin ? options.promptOrigin() : { source: 'home' as AgentPromptSource, originUrl: null };
  // A save that ends without an answer still counts as done: the agent exists and must open.
  const saved = await firstOrCancelled(deps.agentPromptsService.save(deps.projectId, deps.token, {
    id_faq_kb: faqKb._id,
    text: normalizedPrompt,
    language: deps.language,
    source,
    origin: originUrl ? { kind: 'web', url: originUrl } : { kind: 'dashboard' },
    attachments,
  }), until$);
  if (saved === CANCELLED) { return null; }

  deps.openEditor(faqKb);
  return { botId: faqKb._id };
}
