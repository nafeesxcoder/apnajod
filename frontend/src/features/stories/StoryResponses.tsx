import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { chatApi } from "../../api/chatApi";
import { safetyApi } from "../../api/safetyApi";
import { storyApi, type StoryResponses, type StorySticker } from "../../api/storyApi";
import { fonts, palette, radius } from "../../theme";
import { Avatar, Sheet } from "../posts/PostSheets";
import { timeAgo } from "../posts/postFormat";
import { newestFirst, orderViewers } from "./storyOrder";

/** Typing an answer to someone's question sticker. */
export function AnswerSheet({
  target,
  accessToken,
  onClose,
}: {
  target: { storyId: string; stickerId: string; prompt: string } | null;
  accessToken: string;
  onClose: () => void;
}) {
  const [body, setBody] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  useEffect(() => {
    if (target) {
      setBody("");
      setState("idle");
      setError("");
    }
  }, [target]);

  const send = async () => {
    if (!target || !body.trim() || state === "sending") return;
    setState("sending");
    setError("");
    try {
      await storyApi.answer(accessToken, target.storyId, target.stickerId, body.trim());
      setState("sent");
      setTimeout(onClose, 900);
    } catch (e: any) {
      setError(e?.message || "Could not send your answer.");
      setState("idle");
    }
  };

  return (
    <Sheet visible={!!target} title={target?.prompt || "Answer"} onClose={onClose}>
      {state === "sent" ? (
        <View style={{ alignItems: "center", padding: 28, gap: 8 }}>
          <Ionicons name="checkmark-circle" size={44} color={palette.emerald} />
          <Text style={{ fontFamily: fonts.bodyBold, fontSize: 16, color: palette.ink }}>Sent</Text>
        </View>
      ) : (
        <View style={{ padding: 14, gap: 10 }}>
          <TextInput
            autoFocus
            multiline
            value={body}
            onChangeText={setBody}
            maxLength={300}
            placeholder="Type your answer..."
            placeholderTextColor={palette.slate}
            accessibilityLabel="Your answer"
            style={{
              minHeight: 90,
              borderRadius: 14,
              backgroundColor: palette.paperSand,
              padding: 12,
              fontFamily: fonts.body,
              fontSize: 15,
              color: palette.ink,
              textAlignVertical: "top",
              ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null),
            }}
          />
          {!!error && <Text style={{ fontFamily: fonts.body, fontSize: 13, color: palette.crimson }}>{error}</Text>}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send answer"
            onPress={() => void send()}
            disabled={!body.trim() || state === "sending"}
            style={{ minHeight: 46, borderRadius: radius.pill, backgroundColor: palette.crimson, alignItems: "center", justifyContent: "center", opacity: body.trim() ? 1 : 0.5 }}
          >
            {state === "sending" ? <ActivityIndicator color="#FFFFFF" /> : <Text style={{ fontFamily: fonts.bodyBold, fontSize: 15, color: "#FFFFFF" }}>Send</Text>}
          </Pressable>
          <Text style={{ fontFamily: fonts.body, fontSize: 12, color: palette.slate, textAlign: "center" }}>Only they can see your answer.</Text>
        </View>
      )}
    </Sheet>
  );
}

type Person = StoryResponses["views"][number]["user"];

/** A section heading, like Instagram's: a bold title with the count beside it. */
function SectionHeader({ title, count }: { title: string; count: number }) {
  return (
    <Text accessibilityRole="header" style={{ fontFamily: fonts.bodyBold, fontSize: 15, color: palette.ink, paddingHorizontal: 16, paddingTop: 18, paddingBottom: 8 }}>
      {title} <Text style={{ fontFamily: fonts.body, color: palette.slate }}>{count}</Text>
    </Text>
  );
}

/** Nothing in a section yet: one grey line. */
function Empty({ text }: { text: string }) {
  return <Text style={{ fontFamily: fonts.body, fontSize: 13, color: palette.slate, paddingHorizontal: 16, paddingVertical: 8 }}>{text}</Text>;
}

/** A person, like a row in Instagram's viewers list: picture, name, time, and a red heart if they liked. */
function PersonRow({ user, sub, liked = false }: { user: Person; sub: string; liked?: boolean }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8 }}>
      <Avatar person={user} size={44} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: palette.ink }}>
          {user.username}
        </Text>
        <Text style={{ fontFamily: fonts.body, fontSize: 13, color: palette.slate, marginTop: 1 }}>{sub}</Text>
      </View>
      {liked && <Ionicons name="heart" size={20} color="#FF3B5C" />}
    </View>
  );
}

/**
 * A viewer, like Instagram's "Who viewed your story" row: picture (a red heart
 * on it if they liked), username in bold and name in grey, then a menu and a
 * send button.
 */
function ViewerRow({
  user,
  at,
  liked,
  hidden,
  onMenu,
  onSend,
}: {
  user: Person;
  at: string;
  liked: boolean;
  hidden: boolean;
  onMenu: () => void;
  onSend: () => void;
}) {
  const second = user.name && user.name !== user.username ? user.name : timeAgo(at);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8 }}>
      <View>
        <Avatar person={user} size={52} />
        {liked && (
          <View style={{ position: "absolute", right: -2, bottom: -2, width: 20, height: 20, borderRadius: 10, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" }}>
            <Ionicons name="heart" size={14} color="#FF3B5C" />
          </View>
        )}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontFamily: fonts.bodyBold, fontSize: 15, color: palette.ink }}>
          {user.username}
        </Text>
        <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 14, color: palette.slate, marginTop: 1 }}>
          {hidden ? "Story hidden from them" : second}
        </Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Options for ${user.username}`} hitSlop={8} onPress={onMenu} style={{ padding: 6 }}>
        <Ionicons name="ellipsis-vertical" size={20} color={palette.ink} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Send a message to ${user.username}`} hitSlop={8} onPress={onSend} style={{ padding: 6 }}>
        <Ionicons name="paper-plane-outline" size={22} color={palette.ink} />
      </Pressable>
    </View>
  );
}

/** Instagram's bar at the top of the activity: views (the list below), and likes. */
function ActivityTabs({ views, likes }: { views: number; likes: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 22, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: palette.rule }}>
      <View accessible accessibilityLabel={`${views} ${views === 1 ? "view" : "views"}`} style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: palette.crimson }}>
        <Ionicons name="people-outline" size={22} color={palette.crimson} />
        <Text style={{ fontFamily: fonts.bodyBold, fontSize: 16, color: palette.crimson }}>{views}</Text>
      </View>
      <View accessible accessibilityLabel={`${likes} ${likes === 1 ? "like" : "likes"}`} style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 12 }}>
        <Ionicons name="heart-outline" size={22} color={palette.slate} />
        <Text style={{ fontFamily: fonts.bodyBold, fontSize: 16, color: palette.slate }}>{likes}</Text>
      </View>
    </View>
  );
}

/** Your story's activity: who saw it, who liked it, the poll votes and the answers. Only you see this. */
export function ResponsesSheet({
  storyId,
  stickers,
  accessToken,
  onClose,
  onOpenProfile,
}: {
  storyId: string | null;
  stickers: StorySticker[];
  accessToken: string;
  onClose: () => void;
  /** View a viewer's profile (the story closes first). */
  onOpenProfile?: (userId: string) => void;
}) {
  const [data, setData] = useState<StoryResponses | null>(null);
  const [error, setError] = useState("");
  // Who your story is hidden from, the viewer whose menu is open, and the one you're messaging.
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [menuFor, setMenuFor] = useState<Person | null>(null);
  const [sendTo, setSendTo] = useState<Person | null>(null);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState<"idle" | "sending" | "sent" | "error">("idle");
  useEffect(() => {
    if (!storyId) return;
    setData(null);
    setError("");
    storyApi
      .responses(accessToken, storyId)
      .then(setData)
      .catch((e) => setError(e?.message || "Could not load responses."));
    storyApi
      .hidden(accessToken)
      .then((people) => setHidden(new Set(people.map((p) => p.userId))))
      .catch(() => undefined);
  }, [storyId, accessToken]);

  const toggleHidden = async (user: Person) => {
    const was = hidden.has(user.userId);
    setHidden((h) => {
      const next = new Set(h);
      if (was) next.delete(user.userId);
      else next.add(user.userId);
      return next;
    });
    try {
      if (was) await storyApi.unhideFrom(accessToken, user.userId);
      else await storyApi.hideFrom(accessToken, user.userId);
    } catch (e: any) {
      // Put it back as it was.
      setHidden((h) => {
        const next = new Set(h);
        if (was) next.add(user.userId);
        else next.delete(user.userId);
        return next;
      });
      Alert.alert("Story", e?.message || "Could not change who sees your story.");
    }
  };

  const block = (user: Person) =>
    Alert.alert(`Block ${user.username}?`, "They won't be able to find you, see your stories or message you.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Block",
        style: "destructive",
        onPress: () => void safetyApi.block(accessToken, user.userId).catch((e: any) => Alert.alert("Block", e?.message || "Could not block them.")),
      },
    ]);

  const sendMessage = async () => {
    const text = message.trim();
    if (!sendTo || !text || sending === "sending") return;
    setSending("sending");
    const result = await chatApi
      .sendMessage(accessToken, sendTo.userId, {
        id: `story-viewer-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        type: "text",
        text: text.slice(0, 1000),
        createdAt: Date.now(),
        status: "sent",
      })
      .catch(() => null);
    if (result?.saved) {
      setSending("sent");
      setTimeout(() => {
        setSendTo(null);
        setMessage("");
        setSending("idle");
      }, 800);
    } else setSending("error");
  };

  const polls = stickers.filter((s) => s.kind === "poll") as Extract<StorySticker, { kind: "poll" }>[];
  const hasQuestion = stickers.some((s) => s.kind === "question");

  return (
    <Sheet visible={!!storyId} title="Story activity" tall onClose={onClose}>
      {!data ? (
        error ? (
          <Text style={{ fontFamily: fonts.body, fontSize: 14, color: palette.crimson, textAlign: "center", padding: 24 }}>{error}</Text>
        ) : (
          <ActivityIndicator color={palette.crimson} style={{ marginTop: 30 }} />
        )
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 24 }}>
          <ActivityTabs views={data.views.length} likes={data.likes.length} />
          <Text accessibilityRole="header" style={{ fontFamily: fonts.bodyBold, fontSize: 17, color: palette.ink, paddingHorizontal: 16, paddingTop: 18, paddingBottom: 6 }}>
            Who viewed your story
          </Text>
          {data.views.length === 0 ? (
            <Empty text="Nobody has seen it yet." />
          ) : (
            orderViewers(data.views).map((v) => (
              <ViewerRow
                key={`view-${v.user.userId}`}
                user={v.user}
                at={v.at}
                liked={v.liked}
                hidden={hidden.has(v.user.userId)}
                onMenu={() => setMenuFor(v.user)}
                onSend={() => {
                  setMessage("");
                  setSending("idle");
                  setSendTo(v.user);
                }}
              />
            ))
          )}

          <SectionHeader title="Likes" count={data.likes.length} />
          {data.likes.length === 0 ? (
            <Empty text="No likes yet." />
          ) : (
            newestFirst(data.likes).map((l) => <PersonRow key={`like-${l.user.userId}`} user={l.user} sub={timeAgo(l.at)} liked />)
          )}

          {polls.map((poll) => {
            const votes = data.votes.filter((v) => v.stickerId === poll.id);
            return (
              <View key={poll.id}>
                <SectionHeader title={poll.question || "Poll"} count={votes.length} />
                {poll.options.map((option, index) => {
                  const these = votes.filter((v) => v.choice === index);
                  const pct = votes.length ? Math.round((these.length / votes.length) * 100) : 0;
                  return (
                    <View key={index} style={{ paddingHorizontal: 16, paddingVertical: 8, gap: 6 }}>
                      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                        <Text style={{ flex: 1, fontFamily: fonts.bodySemi, fontSize: 14, color: palette.ink }}>{option}</Text>
                        <Text style={{ fontFamily: fonts.body, fontSize: 13, color: palette.slate }}>
                          {these.length} · {pct}%
                        </Text>
                      </View>
                      <View style={{ height: 6, borderRadius: 3, backgroundColor: palette.paperSand, overflow: "hidden" }}>
                        <View style={{ height: 6, width: `${pct}%`, backgroundColor: palette.crimson }} />
                      </View>
                      {these.length > 0 && (
                        <Text style={{ fontFamily: fonts.body, fontSize: 13, color: palette.slate }}>
                          {these.map((v) => v.user.username).join(", ")}
                        </Text>
                      )}
                    </View>
                  );
                })}
              </View>
            );
          })}

          {hasQuestion && (
            <View>
              <SectionHeader title="Answers" count={data.answers.length} />
              {data.answers.length === 0 ? (
                <Empty text="No answers yet." />
              ) : (
                data.answers.map((a) => (
                  <View key={a.id} style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, paddingHorizontal: 16, paddingVertical: 8 }}>
                    <Avatar person={a.user} size={36} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: palette.ink }}>
                        {a.user.username} <Text style={{ fontFamily: fonts.body, fontSize: 13, color: palette.slate }}>{timeAgo(a.at)}</Text>
                      </Text>
                      <Text style={{ fontFamily: fonts.body, fontSize: 14, color: palette.ink, marginTop: 2 }}>{a.body}</Text>
                    </View>
                  </View>
                ))
              )}
            </View>
          )}

          <Text style={{ fontFamily: fonts.body, fontSize: 12, color: palette.slate, textAlign: "center", paddingHorizontal: 16, paddingTop: 20 }}>
            Only you can see this.
          </Text>
        </ScrollView>
      )}

      {/* A viewer's menu, like Instagram's. */}
      <Sheet visible={!!menuFor} title={menuFor?.username || ""} onClose={() => setMenuFor(null)}>
        {menuFor && (
          <View style={{ paddingVertical: 6 }}>
            {[
              { label: "Block", danger: true, run: () => block(menuFor) },
              { label: hidden.has(menuFor.userId) ? "Show your story" : "Hide your story", run: () => void toggleHidden(menuFor) },
              ...(onOpenProfile ? [{ label: "View profile", run: () => onOpenProfile(menuFor.userId) }] : []),
            ].map((option) => (
              <Pressable
                key={option.label}
                accessibilityRole="button"
                accessibilityLabel={option.label}
                onPress={() => {
                  setMenuFor(null);
                  setTimeout(option.run, 250);
                }}
                style={{ paddingHorizontal: 18, paddingVertical: 15 }}
              >
                <Text style={{ fontFamily: fonts.body, fontSize: 16, color: "danger" in option && option.danger ? "#E0245E" : palette.ink }}>{option.label}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </Sheet>

      {/* Send a message to a viewer, straight from the list. */}
      <Sheet visible={!!sendTo} title={sendTo ? `Message ${sendTo.username}` : ""} onClose={() => setSendTo(null)}>
        {sending === "sent" ? (
          <View style={{ alignItems: "center", padding: 28, gap: 8 }}>
            <Ionicons name="checkmark-circle" size={44} color={palette.emerald} />
            <Text style={{ fontFamily: fonts.bodyBold, fontSize: 16, color: palette.ink }}>Sent</Text>
          </View>
        ) : (
          <View style={{ padding: 14, gap: 10 }}>
            <TextInput
              autoFocus
              multiline
              value={message}
              onChangeText={setMessage}
              maxLength={1000}
              placeholder="Write a message..."
              placeholderTextColor={palette.slate}
              accessibilityLabel="Your message"
              style={{
                minHeight: 70,
                borderRadius: 14,
                backgroundColor: palette.paperSand,
                padding: 12,
                fontFamily: fonts.body,
                fontSize: 15,
                color: palette.ink,
                textAlignVertical: "top",
                ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null),
              }}
            />
            {sending === "error" && <Text style={{ fontFamily: fonts.body, fontSize: 13, color: palette.crimson }}>Could not send. Try again.</Text>}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send message"
              onPress={() => void sendMessage()}
              disabled={!message.trim() || sending === "sending"}
              style={{ minHeight: 46, borderRadius: radius.pill, backgroundColor: palette.crimson, alignItems: "center", justifyContent: "center", opacity: message.trim() ? 1 : 0.5 }}
            >
              {sending === "sending" ? <ActivityIndicator color="#FFFFFF" /> : <Text style={{ fontFamily: fonts.bodyBold, fontSize: 15, color: "#FFFFFF" }}>Send</Text>}
            </Pressable>
          </View>
        )}
      </Sheet>
    </Sheet>
  );
}
