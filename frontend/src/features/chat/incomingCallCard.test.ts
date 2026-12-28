import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "../../..");
const read = (path: string) => readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
const compact = (value: string) => value.replace(/\s+/g, "");
const ringer = "modules/call-ringer/android/src/main/java/expo/modules/callringer/";

describe("a put-away call stays away", () => {
  const host = read("src/features/chat/IncomingCallHost.tsx");

  it("Android back on the full screen closes the reply list first, then puts the call away", () => {
    expect(host).toContain("if (replyOpen) setReplyOpen(false);");
    expect(host).toContain("else setHiddenId(incoming.id);");
  });

  it("Android back on the floating card puts it away before the app's own back handling", () => {
    expect(host).toContain('BackHandler.addEventListener("hardwareBackPress"');
    expect(host).toContain("setHiddenId(incomingId);");
    expect(host).toContain("return true;");
  });

  it("a call answered or turned down is remembered, so a poll or a stale notification cannot bring it back", () => {
    expect(host.match(/handledRef\.current\.add\(incoming\.id\);/g)).toHaveLength(2);
    expect(compact(host)).toContain("if(!call||handledRef.current.has(call.id)){");
    expect(compact(host)).toContain("if(handledRef.current.has(payload.callId))return;");
  });

  it("only a notification (a tap, or its Accept) brings a put-away call back", () => {
    expect(host).toContain("setHiddenId(null);");
    const poll = host.slice(host.indexOf("const check = () =>"), host.indexOf("const socket = getChatSocket();"));
    expect(poll).not.toContain("setHiddenId");
  });

  it("a put-away call keeps ringing until it is answered: the ring is not stopped by putting it away", () => {
    const ring = host.slice(host.indexOf("useEffect(() => {\n    if (!incomingId || busy) return;"));
    expect(ring.slice(0, ring.indexOf("}, [incomingId, busy]);"))).not.toContain("setHiddenId");
  });
});

describe("a call with the phone open is a floating card, like a normal call", () => {
  const host = read("src/features/chat/IncomingCallHost.tsx");

  it("the whole screen is used for a call while the phone is locked or the app is open", () => {
    expect(host).toContain('setFullScreenId(callRinger?.isDeviceLocked?.() || AppState.currentState === "active" ? payload.callId : null);');
    expect(host).toContain('if (AppState.currentState === "active") setFullScreenId(call.id);');
    expect(host).toContain("const floating = !!incoming && !busy && hiddenId !== incoming.id && fullScreenId !== incoming.id;");
    expect(host).toContain('presentationStyle="fullScreen"');
  });

  it("the card has Accept and Decline, and is used instead of the full screen when the phone is open", () => {
    expect(host).toContain("function IncomingBanner(");
    expect(host).toContain('accessibilityLabel="Accept"');
    expect(host).toContain('accessibilityLabel="Decline"');
    expect(host).toContain("if (floating) {");
  });

  it("the native side can say whether the phone is locked, and an older build just shows the card", () => {
    const module = read(ringer + "CallRingerModule.kt");
    expect(module).toContain('Function("isDeviceLocked")');
    expect(module).toContain("(context.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager).isKeyguardLocked");
    expect(read("modules/call-ringer/index.ts")).toContain("isDeviceLocked?(): boolean;");
  });
});

describe("a call that is over does not come back when the app relaunches", () => {
  const push = read("src/app/push/nativePush.native.ts");

  it("a launch link is shown only while its call is still ringing and is the newest incoming call", () => {
    expect(push).toContain("const { status } = await callApi.getStatus(accessToken, callId);");
    expect(push).toContain('if (status !== "ringing") return false;');
    expect(push).toContain("const incoming = await callApi.getIncoming(accessToken);");
    expect(push).toContain("return incoming?.id === callId;");
    expect(push).toContain("void Linking.getInitialURL().then((url) => onCallUrl(url, true))");
  });

  it("an app opened by a call keeps showing over the lock screen until that call has loaded and ended", () => {
    const host = read("src/features/chat/IncomingCallHost.tsx");
    expect(compact(host)).toContain(compact("if (!hadCallRef.current) return; hadCallRef.current = false; callRinger?.releaseLockScreen?.();"));
  });

  it("an old call's launch link, looked at again after a renewed sign-in, never takes down the call ringing now", () => {
    expect(push).toContain("if (fromLaunch && url === launchLinkDone) return;");
    const host = compact(read("src/features/chat/IncomingCallHost.tsx"));
    expect(host).toContain(compact("onIncomingCallOver(() => { if (!hadCallRef.current) callRinger?.releaseLockScreen?.(); })"));
  });

  it("a live tap on the notification is checked against the server too, before the call is shown", () => {
    expect(compact(push)).toContain(compact("void stillRinging(call.callId, fromLaunch).then((ringing) => { if (fromLaunch && ringing !== null) launchLinkDone = url; if (ringing === false) incomingCallOver(); if (!ringing) return; showIncomingCall({"));
  });
});

describe("the phone's own ringtone, the system default or the one chosen in its sound settings", () => {
  it("rings the phone's actual ringtone, falling back to the default, then the phone's ringtone player", () => {
    const code = read(ringer + "Ringer.kt");
    expect(code).toContain("RingtoneManager.getActualDefaultRingtoneUri(context, RingtoneManager.TYPE_RINGTONE)");
    expect(code).toContain("?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)");
    expect(code).toContain("playWithSystem(context, uri)");
    expect(code).toContain("mp.isLooping = true");
  });
});

describe("the lock screen permission prompt", () => {
  const prompt = read("src/features/app/FullScreenCallPrompt.tsx");

  it("never opens over a call or a locked phone, and is asked later instead", () => {
    expect(prompt).toContain("if (!live || done || callIsOn()) return;");
    expect(prompt).toContain("callRinger?.isDeviceLocked?.() === true || isIncomingCallShowing() || callSession.get().mode !== null");
    expect(read("src/features/chat/IncomingCallHost.tsx")).toContain("setIncomingCallShowing(!!incomingId);");
  });

  it("is asked once ever: marked as asked the moment it shows, and never shown again after that", () => {
    expect(prompt).toContain("if (asked || !first) {");
    expect(prompt).toContain('void AsyncStorage.setItem(ASKED_KEY, "1").catch(() => undefined);');
  });
});
