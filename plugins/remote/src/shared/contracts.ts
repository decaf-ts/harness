/**
 * @module harness-remote/shared/contracts
 * @description What the remote control screen and the server share.
 */
import type { RemoteAccess, RemoteTunnel, RemoteWay } from "./models/RemoteSettings.js";

/** State of the connection between the phone and this computer. */
export type RemoteStatus =
  | "off"
  | "missing"
  | "starting"
  | "consent"
  | "on"
  | "failed";

/** What is missing for remote control to open, in plain words. */
export interface RemoteMissing {
  readonly code:
    | "client"
    | "way"
    | "command"
    | "login"
    | "stopped"
    | "https"
    | "permission"
    | "ports"
    | "port"
    | "status"
    | "address"
    | "program"
    | "token"
    | "vault"
    | "domain"
    | "websocket"
    | "failed";
  readonly message: string;
  /** The command the user runs, when one fixes it. */
  readonly instruction?: string;
  /** The link the user opens, when one fixes it. */
  readonly link?: string;
  /** The command that builds what is missing, when one does. */
  readonly command?: string;
  /** What the one-click Install button installs, when it is offered on this computer. */
  readonly install?: "tailscale" | "cloudflared";
}

/** One admitted device as the screen sees it; never its token or hash. */
export interface RemoteDeviceView {
  readonly id: string;
  readonly label: string;
  readonly way: RemoteWay;
  readonly host: string;
  readonly enteredBy: string;
  readonly createdAt: number;
  readonly lastSeenAt: number;
  readonly expiresAt: number;
}

/** One waiting request to enter, with the time it has left. */
export interface RemoteRequestView {
  readonly id: string;
  readonly label: string;
  /** Address Tailscale proved for the connection, or null when nothing can be trusted. */
  readonly address: string | null;
  /** Name Tailscale proved for the connection (its official identity header), when present. */
  readonly identity?: string | null;
  /** Short code shown on the phone and the computer; absent under Cloudflare's public door. */
  readonly code?: string;
  readonly createdAt: number;
  readonly expiresAt: number;
  readonly timeLeftMs: number;
}

/** The download of the tunnel program, when it is offered and not found. */
export interface RemoteDownloadView {
  readonly version: string;
  readonly source: string;
  readonly bytes: number;
  readonly state:
    | "absent"
    | "downloading"
    | "verifying"
    | "extracting"
    | "authorizing"
    | "installing"
    | "ready"
    | "failed";
  readonly progress: number;
  /** Why the download failed, when it did. */
  readonly code?: string;
}

/** State of the one-click install of what is missing, as the screen reads it. */
export interface RemoteInstallView {
  readonly kind: "tailscale" | "cloudflared";
  readonly state:
    | "absent"
    | "downloading"
    | "verifying"
    | "extracting"
    | "authorizing"
    | "installing"
    | "ready"
    | "failed";
  /** Share of the download received, 0 to 1; 1 when the install ended ready. */
  readonly progress: number;
  /** Why the install failed, when it did; never text of a process. */
  readonly code?: string;
  /** Command a person can run by hand when the failure names one (for example no curl). */
  readonly manualCommand?: string;
}

/**
 * What starting the Tailscale login answers: the official sign-in link it printed, when it came.
 * `refused` is true when `tailscale up` was denied for lack of the operator; the state then carries
 * the permission step.
 */
export interface RemoteSignInView {
  readonly link?: string;
  readonly refused?: boolean;
}

/** The state the screen reads from `GET /remote/state`; never a secret. */
export interface RemoteState {
  readonly status: RemoteStatus;
  readonly way: RemoteWay;
  readonly tunnel: RemoteTunnel;
  readonly address: string | null;
  readonly missing: RemoteMissing | null;
  readonly reason: string | null;
  readonly port: number | null;
  readonly terminal: boolean;
  /** Whether the entry PIN is on; never the PIN itself. */
  readonly pin: boolean;
  /** True when the entry PIN turned itself off after 10 wrong tries in a row. */
  readonly pinTurnedOff: boolean;
  /** When the one entry code ends, or null when none is current. */
  readonly qrExpiresAt: number | null;
  /** Whether a Cloudflare tunnel token is in the vault; never the token. */
  readonly tokenSaved: boolean;
  /** The download of `cloudflared` when this way is chosen and no program was found. */
  readonly download: RemoteDownloadView | null;
  /** State of the one-click install of what is missing, when one ran or runs. */
  readonly install: RemoteInstallView | null;
  /** How much admitted devices may do now. */
  readonly access: RemoteAccess;
  /** True when this answer is shown to an admitted device (the page offers Leave). */
  readonly device: boolean;
  readonly devices: RemoteDeviceView[];
  readonly requests: RemoteRequestView[];
  /** Total requests waiting now, when the list is shortened for the screen. */
  readonly waitingCount?: number;
  /** True when the waiting list is full and the QR code is the way in. */
  readonly requestsFull?: boolean;
}

/** Body of `POST /remote/start`; the acceptance is required for a public address. */
export interface RemoteStartBody {
  readonly accepted?: unknown;
}

/** Body of `POST /remote/requests/:id`. */
export interface RemoteRequestDecisionBody {
  readonly admit?: unknown;
}

/** The one code of entry and its end, shown to the owner once. */
export interface RemoteQrView {
  readonly link: string;
  readonly expiresAt: number;
}
