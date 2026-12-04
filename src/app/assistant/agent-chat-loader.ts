/** The host half of the agent-chat protocol, as the dashboard uses it.
 *
 *  Mirrors `web/chat/src/host-adapter/index.ts` in tiledesk-agent-runtime. The adapter module is
 *  fetched from the chat's origin at run time, so these types are all that keeps our calls honest
 *  at compile time; PROTOCOL_VERSION catches drift at run time. */
export const SUPPORTED_PROTOCOL_VERSION = 1;

export interface HostTheme { mode: 'light' | 'dark'; palette?: { accent?: string }; }

export interface HostConfig {
  theme?: HostTheme;
  baseUrl?: string;
  token?: string;
  projectId?: string;
  flowId?: string;
  generateTitle?: boolean;
  dashboardUrl?: string;
  hostFeatures?: string[];
}

export type ToolHandler = (args: Record<string, unknown>) => Promise<unknown>;
export type OpenPageHandler = (page: string, id?: string, params?: Record<string, string>) => void;
/** Asked from the chat's own header (host feature `panel-controls`). */
export type PanelAction = 'expand' | 'restore' | 'close';
/** What the host tells the chat about its panel, so its header shows the right controls. */
export type PanelState = 'side' | 'expanded';
export type PanelHandler = (action: PanelAction) => void;
/** The chat's word on a hand-off the dashboard holds (host feature `handoff`): go ahead now, or not on its own. */
export type HandoffAction = 'proceed' | 'cancel';
export type HandoffHandler = (id: string, action: HandoffAction) => void;

export interface AgentChatHost {
  registerTool(name: string, handler: ToolHandler): void;
  setContext(ctx: { projectId: string; flowId?: string }): void;
  setToken(token: string): void;
  onOpenPage?(handler: OpenPageHandler): () => void;
  /** Newer chats only: call them only when present. */
  onPanel?(handler: PanelHandler): (() => void) | void;
  setPanelState?(state: PanelState): void;
  /** Newer chats only (host feature `prompt`): send a message the user wrote in the dashboard, as if typed
   *  in the chat. Held until the chat is ready; resolves false when it cannot be delivered. */
  sendPrompt?(text: string, opts?: { newConversation?: boolean }): Promise<boolean>;
  /** What the chat announced when ready (e.g. `handoff`); empty before. */
  features?(): string[];
  /** Newer chats only (host feature `handoff`): the chat says a hand-off (a tool result's `handoff_id`) may go
   *  ahead or must not go ahead on its own. The id is well-formed but not known to be ours. */
  onHandoff?(handler: HandoffHandler): () => void;
  destroy(): void;
}

export interface AgentChatHostOptions {
  iframe: HTMLIFrameElement;
  chatOrigin: string;
  getConfig: () => HostConfig;
}

export interface AgentChatAdapterModule {
  createAgentChatHost(opts: AgentChatHostOptions): AgentChatHost;
  PROTOCOL_VERSION: number;
}

export class AgentChatLoadError extends Error {
  constructor(message: string) {
    super(message);
    Object.setPrototypeOf(this, AgentChatLoadError.prototype);
    this.name = 'AgentChatLoadError';
  }
}

/** Import a module by an address only known at run time. webpack would try to resolve a plain
 *  `import(variable)` into a chunk at build time and fail; building it inside `new Function`
 *  puts it beyond the bundler's view. It is also the seam the tests replace. */
export const moduleImporter = {
  load: new Function('url', 'return import(url)') as (url: string) => Promise<any>
};

/** New on every page load, fixed within one: the adapter is served under a fixed name without
 *  Cache-Control, so a browser could keep a copy older than the deployed chat. */
const ADAPTER_CACHE_BUSTER = Date.now();

export async function loadAgentChatAdapter(chatUrl: string): Promise<AgentChatAdapterModule> {
  const url = `${chatUrl}/adapter/agent-chat-host.js?v=${ADAPTER_CACHE_BUSTER}`;
  let mod: any;
  try {
    mod = await moduleImporter.load(url);
  } catch {
    throw new AgentChatLoadError(
      `The assistant chat at ${chatUrl} did not serve a usable adapter at /adapter/agent-chat-host.js. ` +
      `Either it is unreachable, or that location lacks an Access-Control-Allow-Origin header for ${location.origin}.`);
  }
  // The chat's nginx answers an unknown path with index.html and status 200, so a wrong address
  // arrives as HTML and fails as an unreadable parse error: check for the export instead.
  if (typeof mod?.createAgentChatHost !== 'function') {
    throw new AgentChatLoadError(
      `${url} answered, but exports no createAgentChatHost. The chat is probably serving its index page there.`);
  }
  if (mod.PROTOCOL_VERSION !== SUPPORTED_PROTOCOL_VERSION) {
    throw new AgentChatLoadError(
      `The chat speaks protocol v${mod.PROTOCOL_VERSION}; the dashboard speaks v${SUPPORTED_PROTOCOL_VERSION}.`);
  }
  return mod as AgentChatAdapterModule;
}
