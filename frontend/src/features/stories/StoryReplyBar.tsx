import { useEffect, useRef, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, Share, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { chatApi } from "../../api/chatApi";
import { storyApi } from "../../api/storyApi";
import { fonts } from "../../theme";
import { keyboardBehavior } from "../../layout/keyboardBehavior";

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
      hitSlop={10}
      style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
    >
      <Ionicons name={liked ? "heart" : "heart-outline"} size={28} color={liked ? "#FF3B5C" : "#FFFFFF"} />
    </Pressable>
  );
}

/**
 * At the bottom of someone else's story, like Instagram: a "Send message"
 * box, then the heart (a like, for anyone) and share. For matches a reply
 * and emoji reactions go to your chat with them as a normal message - only
 * matches can chat.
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
      hitSlop={10}
      onPress={() => void shareStory(mediaUrl, username)}
      style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
    >
      <Ionicons name="paper-plane-outline" size={26} color="#FFFFFF" />
    </Pressable>
  );
  const boxStyle = {
    flex: 1,
    minHeight: 46,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.75)",
    paddingHorizontal: 16,
    justifyContent: "center" as const,
    backgroundColor: "rgba(0,0,0,0.25)",
  };

  if (!canReply) {
    return (
      <View
        pointerEvents="box-none"
        style={{ position: "absolute", left: 0, right: 0, bottom: insets.bottom + 6, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12 }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send message"
          onPress={() => Alert.alert("Message", `Match with @${username} to reply.`)}
          style={boxStyle}
        >
          <Text style={{ fontFamily: fonts.body, fontSize: 15, color: "rgba(255,255,255,0.75)" }}>Send message</Text>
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
      <View style={{ paddingHorizontal: 12, paddingBottom: insets.bottom + 10, gap: 10 }}>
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
          <View style={{ flexDirection: "row", justifyContent: "space-around" }}>
            {STORY_REACTIONS.map((emoji) => (
              <Pressable key={emoji} accessibilityRole="button" accessibilityLabel={`React ${emoji}`} onPress={() => void send(emoji, true)} style={{ padding: 6 }}>
                <Text style={{ fontSize: 30 }}>{emoji}</Text>
              </Pressable>
            ))}
          </View>
        )}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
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
              placeholderTextColor="rgba(255,255,255,0.75)"
              accessibilityLabel="Send message"
              style={{ fontFamily: fonts.body, fontSize: 15, color: "#FFFFFF", paddingVertical: 8, ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null) }}
            />
          </View>
          {text.trim() ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Send reply" onPress={() => void send(text, false)} style={{ height: 46, justifyContent: "center", paddingHorizontal: 4 }}>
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

/**
 * Your own story, with Instagram's row at the bottom: activity (who saw and
 * liked it), share, boost, highlight, mention and more.
 */
export function OwnStoryBar({
  mediaUrl,
  onActivity,
  onMore,
}: {
  mediaUrl?: string;
  onActivity: () => void;
  onMore: () => void;
}) {
  const insets = useSafeAreaInsets();
  const notYet = (what: string) => Alert.alert(what, `${what} abhi app mein nahi hai. Jaldi aayega.`);
  const items: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }[] = [
    { icon: "people-outline", label: "Activity", onPress: onActivity },
    { icon: "paper-plane-outline", label: "Share to", onPress: () => void shareStory(mediaUrl) },
    {
      icon: "trending-up-outline",
      label: "Boost",
      onPress: () => Alert.alert("Boost", "Boost ka option Premium screen par hai: Profile → See plans."),
    },
    { icon: "heart-circle-outline", label: "Highlight", onPress: () => notYet("Highlight") },
    { icon: "at-outline", label: "Mention", onPress: () => notYet("Mention") },
    { icon: "ellipsis-horizontal", label: "More", onPress: onMore },
  ];
  return (
    <View
      pointerEvents="box-none"
      style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingTop: 14, paddingBottom: insets.bottom + 10, backgroundColor: "rgba(0,0,0,0.2)" }}
    >
      <View style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 8 }}>
        {items.map((item) => (
          <Pressable
            key={item.label}
            accessibilityRole="button"
            accessibilityLabel={item.label}
            onPress={item.onPress}
            hitSlop={6}
            style={{ alignItems: "center", gap: 4, minWidth: 58 }}
          >
            <Ionicons name={item.icon} size={24} color="#FFFFFF" />
            <Text style={{ fontFamily: fonts.body, fontSize: 11, color: "#FFFFFF" }}>{item.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
