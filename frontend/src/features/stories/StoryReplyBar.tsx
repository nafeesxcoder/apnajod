import { useEffect, useRef, useState } from "react";
import { Alert, Image, KeyboardAvoidingView, Platform, Pressable, Share, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { chatApi } from "../../api/chatApi";
import { storyApi } from "../../api/storyApi";
import { fonts } from "../../theme";
import { keyboardBehavior } from "../../layout/keyboardBehavior";
import { GlassSurface } from "./StoryGlass";

export const STORY_REACTIONS = ["❤️", "😂", "😮", "😢", "👏", "🔥"] as const;

/** Share a story's photo or video with the phone's share sheet. */
export async function shareStory(mediaUrl: string | undefined, username?: string) {
  if (!mediaUrl) return;
  const who = username ? `${username}'s story` : "A story";
  try {
    await Share.share({ message: `${who} on Apnajoda: ${mediaUrl}` });
  } catch {
    // Cancelled or not available: nothing to do.
  }
}

/** "Replied to your story" over a chat message that answered a story. */
export function StoryReplyLabel({ mine, reaction, plain = false }: { mine: boolean; reaction: boolean; plain?: boolean }) {
  // On your own coloured bubble the label is light; a big emoji has no bubble, so it stays grey.
  const light = mine && !plain;
  const text = mine
    ? reaction
      ? "You reacted to their story"
      : "You replied to their story"
    : reaction
      ? "Reacted to your story"
      : "Replied to your story";
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 3 }}>
      <Ionicons name={reaction ? "heart" : "arrow-undo"} size={12} color={light ? "rgba(255,255,255,0.8)" : "#5B5478"} />
      <Text style={{ fontFamily: fonts.body, fontSize: 12, color: light ? "rgba(255,255,255,0.85)" : "#5B5478" }}>{text}</Text>
    </View>
  );
}

/**
 * The heart on someone's story: a like, for anyone who can see it. It is
 * kept with the story and deleted with it after 24 hours.
 */
function LikeHeart({
  storyId,
  liked,
  accessToken,
  onLiked,
}: {
  storyId: string;
  liked: boolean;
  accessToken: string;
  onLiked: (liked: boolean) => void;
}) {
  const toggle = () => {
    const next = !liked;
    onLiked(next);
    void storyApi.like(accessToken, storyId, next).catch(() => onLiked(!next));
  };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={liked ? "Unlike story" : "Like story"}
      accessibilityState={{ selected: liked }}
      onPress={toggle}
      hitSlop={8}
      style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
    >
      <Ionicons name={liked ? "heart" : "heart-outline"} size={26} color={liked ? "#FF3B5C" : "#FFFFFF"} />
    </Pressable>
  );
}

/**
 * At the bottom of someone else's story, like Instagram: a "Send message" box, a
 * heart (a like, for anyone) and share. For matches a reply and emoji reactions
 * go to your chat with them as a normal message - only matches can chat.
 */
export function StoryReplyBar({
  storyId,
  ownerId,
  username,
  canReply,
  accessToken,
  onBusy,
  liked = false,
  onLiked,
  mediaUrl,
}: {
  storyId: string;
  ownerId: string;
  username: string;
  canReply: boolean;
  accessToken: string;
  /** You liked this story. */
  liked?: boolean;
  onLiked: (liked: boolean) => void;
  /** The story's photo or video, for sharing. */
  mediaUrl?: string;
  /** True while typing or sending, so the story waits. */
  onBusy: (busy: boolean) => void;
}) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const input = useRef<TextInput>(null);

  // A new story: start empty.
  useEffect(() => {
    setText("");
    setState("idle");
  }, [storyId]);
  useEffect(() => {
    onBusy(focused || state === "sending" || !!text.trim());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, state, text]);
  useEffect(() => () => onBusy(false), []); // eslint-disable-line react-hooks/exhaustive-deps

  const heart = <LikeHeart storyId={storyId} liked={liked} accessToken={accessToken} onLiked={onLiked} />;
  const share = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Share story"
      hitSlop={8}
      onPress={() => void shareStory(mediaUrl, username)}
      style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
    >
      <Ionicons name="paper-plane-outline" size={26} color="#FFFFFF" />
    </Pressable>
  );
  // The box, plain like Instagram: a thin light edge and a faint dark fill.
  const boxStyle = {
    flex: 1,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.7)",
    backgroundColor: "rgba(0,0,0,0.3)",
    paddingHorizontal: 18,
    justifyContent: "center" as const,
  };

  if (!canReply) {
    return (
      <View
        pointerEvents="box-none"
        style={{ position: "absolute", left: 0, right: 0, bottom: insets.bottom + 16, flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 16, paddingRight: 16 }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send message"
          onPress={() => Alert.alert("Message", `Match with @${username} to reply.`)}
          style={boxStyle}
        >
          <Text style={{ fontFamily: fonts.body, fontSize: 15, color: "rgba(255,255,255,0.85)" }}>Send message</Text>
        </Pressable>
        {heart}
        {share}
      </View>
    );
  }

  const send = async (body: string, reaction: boolean) => {
    const value = body.trim();
    if (!value || state === "sending") return;
    setState("sending");
    const result = await chatApi
      .sendMessage(accessToken, ownerId, {
        id: `story-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        type: "text",
        text: value.slice(0, 1000),
        storyReply: { reaction },
        createdAt: Date.now(),
        status: "sent",
      })
      .catch(() => null);
    if (result?.saved) {
      setText("");
      setState("sent");
      input.current?.blur();
      setFocused(false);
      setTimeout(() => setState((s) => (s === "sent" ? "idle" : s)), 1400);
    } else setState("error");
  };

  return (
    <KeyboardAvoidingView
      pointerEvents="box-none"
      behavior={keyboardBehavior}
      style={{ position: "absolute", left: 0, right: 0, bottom: 0, top: 0, justifyContent: "flex-end" }}
    >
      <View style={{ paddingLeft: 16, paddingRight: 16, paddingBottom: insets.bottom + 16, gap: 10 }}>
        {state === "sent" && (
          <Text style={{ alignSelf: "center", fontFamily: fonts.bodySemi, fontSize: 13, color: "#FFFFFF", backgroundColor: "rgba(0,0,0,0.55)", paddingHorizontal: 14, paddingVertical: 6, borderRadius: 14 }}>
            Sent
          </Text>
        )}
        {state === "error" && (
          <Text style={{ alignSelf: "center", fontFamily: fonts.body, fontSize: 13, color: "#FFFFFF", backgroundColor: "rgba(179,38,30,0.9)", paddingHorizontal: 14, paddingVertical: 6, borderRadius: 14 }}>
            Could not send. Try again.
          </Text>
        )}
        {focused && (
          <GlassSurface radius={28}>
            <View style={{ flexDirection: "row", justifyContent: "space-around", paddingVertical: 6, paddingHorizontal: 4 }}>
              {STORY_REACTIONS.map((emoji) => (
                <Pressable key={emoji} accessibilityRole="button" accessibilityLabel={`React ${emoji}`} onPress={() => void send(emoji, true)} style={{ padding: 6 }}>
                  <Text style={{ fontSize: 30 }}>{emoji}</Text>
                </Pressable>
              ))}
            </View>
          </GlassSurface>
        )}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View style={boxStyle}>
            <TextInput
              ref={input}
              value={text}
              onChangeText={setText}
              onFocus={() => {
                if (blurTimer.current) clearTimeout(blurTimer.current);
                setFocused(true);
              }}
              // A moment's wait, so tapping a reaction still lands.
              onBlur={() => {
                blurTimer.current = setTimeout(() => setFocused(false), 200);
              }}
              onSubmitEditing={() => void send(text, false)}
              returnKeyType="send"
              maxLength={1000}
              placeholder="Send message"
              placeholderTextColor="rgba(255,255,255,0.8)"
              accessibilityLabel="Send message"
              style={{ fontFamily: fonts.body, fontSize: 15, color: "#FFFFFF", paddingVertical: 0, ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null) }}
            />
          </View>
          {text.trim() ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Send reply" onPress={() => void send(text, false)} style={{ height: 46, justifyContent: "center", paddingHorizontal: 6 }}>
              <Text style={{ fontFamily: fonts.bodyBold, fontSize: 15, color: "#FFFFFF" }}>{state === "sending" ? "..." : "Send"}</Text>
            </Pressable>
          ) : (
            <>
              {heart}
              {share}
            </>
          )}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

/** The newest 3 people who saw your story (the list comes newest first), once each. */
export function latestViewers(views: { user: { userId: string; name: string; avatarUrl: string | null } }[]) {
  const seen = new Set<string>();
  const out: { userId: string; name: string; avatarUrl: string | null }[] = [];
  for (const { user } of views) {
    if (seen.has(user.userId)) continue;
    seen.add(user.userId);
    out.push({ userId: user.userId, name: user.name, avatarUrl: user.avatarUrl });
    if (out.length === 3) break;
  }
  return out;
}

/** Up to 3 small overlapping faces, the newest on top (Instagram's Activity button). */
function ViewerFaces({ faces }: { faces: { userId: string; name: string; avatarUrl: string | null }[] }) {
  const size = 22;
  return (
    <View style={{ flexDirection: "row", height: size }}>
      {faces.map((face, index) => (
        <View
          key={face.userId}
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            marginLeft: index === 0 ? 0 : -size * 0.4,
            // The newest (first) sits on top.
            zIndex: faces.length - index,
            borderWidth: 1.5,
            borderColor: "#FFFFFF",
            backgroundColor: "#7A2449",
            overflow: "hidden",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {face.avatarUrl ? (
            <Image source={{ uri: face.avatarUrl }} style={{ width: "100%", height: "100%" }} />
          ) : (
            <Text style={{ fontFamily: fonts.bodyBold, fontSize: 10, color: "#FFFFFF" }}>{(face.name || "?")[0]!.toUpperCase()}</Text>
          )}
        </View>
      ))}
    </View>
  );
}

/**
 * Your own story, with Instagram's row at the bottom - activity (who saw and
 * liked it), share, mention and more - in one glass dock.
 */
export function OwnStoryBar({
  storyId,
  accessToken,
  mediaUrl,
  onActivity,
  onMention,
  onMore,
}: {
  storyId: string;
  accessToken: string;
  mediaUrl?: string;
  onActivity: () => void;
  /** Mention someone in this story (it is already up). */
  onMention: () => void;
  onMore: () => void;
}) {
  const insets = useSafeAreaInsets();
  // Like Instagram: once people have seen it, Activity shows the latest 3 viewers' faces.
  const [faces, setFaces] = useState<{ userId: string; name: string; avatarUrl: string | null }[]>([]);
  useEffect(() => {
    let live = true;
    setFaces([]);
    void storyApi
      .responses(accessToken, storyId)
      .then((r) => live && setFaces(latestViewers(r.views)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [accessToken, storyId]);
  const items: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }[] = [
    { icon: "people-outline", label: "Activity", onPress: onActivity },
    { icon: "paper-plane-outline", label: "Share to", onPress: () => void shareStory(mediaUrl) },
    { icon: "at-outline", label: "Mention", onPress: onMention },
    { icon: "ellipsis-horizontal", label: "More", onPress: onMore },
  ];
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 12, paddingBottom: insets.bottom + 10 }}>
      <GlassSurface radius={26}>
        {/* Slim, close to the Send message bar's height on other people's stories. */}
        <View style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 6, paddingVertical: 6 }}>
          {items.map((item) => (
            <Pressable
              key={item.label}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              onPress={item.onPress}
              hitSlop={8}
              style={{ alignItems: "center", gap: 2, minWidth: 56 }}
            >
              {item.label === "Activity" && faces.length > 0 ? (
                <ViewerFaces faces={faces} />
              ) : (
                <Ionicons name={item.icon} size={22} color="#FFFFFF" />
              )}
              <Text style={{ fontFamily: fonts.body, fontSize: 11, color: "rgba(255,255,255,0.92)" }}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      </GlassSurface>
    </View>
  );
}
