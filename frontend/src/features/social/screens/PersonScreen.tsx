import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { SafeAreaView } from "react-native-safe-area-context";

import { socialApi, type PersonPage } from "../../../api/socialApi";
import { fonts, palette, radius, typeScale } from "../../../theme";
import { TrustBadge } from "../../../components/TrustBadge";
import { IntentSection } from "../../../components/IntentBadges";
import { GlowPulse, HeartBeat, PressScale, Reveal } from "../../../components/motion";
import { BottomNav, useNavInset } from "../../../components/navigation/BottomNav";
import { LinearGradient } from "expo-linear-gradient";
import { HobbyRow } from "../../../components/HobbyRow";
import { Linking } from "react-native";
import { useFamilyShare } from "../../../components/FamilyShareButton";
import { PostsSection } from "../../profile/components/PostsSection";
import { StoryRing } from "../../stories/StoryRing";
import { loadStories, openStoriesOf, useStoryStatus } from "../../stories/storyStore";
import { GunBadge } from "../../kundli/KundliSheet";
import { kundliApi } from "../../../api/kundliApi";
import { ZoomPhoto } from "../../../components/ZoomPhoto";
import { REPORT_REASONS, Sheet } from "../../posts/PostSheets";
import { safetyApi } from "../../../api/safetyApi";

const MAX_WIDTH = 720;
const SIDE_PADDING = 16;

/** The two buttons under the details, the same size as on your own Profile. */
const actionButton = {
  flex: 1,
  flexDirection: "row" as const,
  alignItems: "center" as const,
  justifyContent: "center" as const,
  gap: 6,
  paddingVertical: 10,
  borderRadius: radius.pill,
  minHeight: 44,
};
const actionText = { fontFamily: fonts.bodySemi, fontSize: 13 };

export function PersonScreen({
  userId,
  navigate,
  navActive = "find",
  onLoad,
  onFollow,
  onMessage,
  onBlock,
  accessToken,
}: {
  /** For "show my family" - only offered once you are a match. */
  accessToken?: string;
  userId: string;
  /** For the bar at the bottom, as on your own Profile (there is no back button). */
  navigate: (screen: any) => void;
  /** The tab you came from (Search, Home, Chats), lit in the bar. */
  navActive?: string;
  onLoad: (userId: string) => Promise<PersonPage>;
  onFollow: (userId: string) => Promise<"accepted" | "pending">;
  onMessage: (page: PersonPage) => void;
  onBlock?: (userId: string, name: string) => void;
}) {
  const [page, setPage] = useState<PersonPage | null>(null);
  const storyStatus = useStoryStatus(userId);
  const [error, setError] = useState("");
  const [muted, setMuted] = useState(false);
  // Load who has a story up, so the ring and a tap on the photo know (the store is only filled on Home otherwise).
  useEffect(() => {
    if (accessToken) void loadStories(accessToken);
  }, [accessToken]);
  useEffect(() => {
    if (!accessToken) return;
    void socialApi
      .muted(accessToken)
      .then((list) => setMuted(list.some((person) => person.userId === userId)))
      .catch(() => undefined);
  }, [accessToken, userId]);
  const toggleMute = async () => {
    if (!accessToken) return;
    if (muted) await socialApi.unmute(accessToken, userId).catch(() => undefined);
    else await socialApi.mute(accessToken, userId).catch(() => undefined);
    setMuted(!muted);
  };
  const [busy, setBusy] = useState(false);
  // The report sheet, opened from the three dots.
  const [reportOpen, setReportOpen] = useState(false);
  // "Show my family" sits beside Message, as "Send to family" does on your own Profile.
  const family = useFamilyShare({
    accessToken,
    targetId: userId,
    name: page?.profile.firstName || page?.user.username || "them",
  });
  // Gun Milan with this person, when both have added a Rashi.
  const [gun, setGun] = useState<{ score: number; max: number; full: boolean } | null>(null);
  useEffect(() => {
    let active = true;
    setGun(null);
    if (!accessToken) return;
    kundliApi
      .with(accessToken, userId)
      .then((k) => active && k.result && setGun({ score: k.result.total, max: k.result.max, full: k.result.full }))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [accessToken, userId]);

  useEffect(() => {
    let active = true;
    setPage(null);
    setError("");
    onLoad(userId)
      .then((p) => active && setPage(p))
      .catch(
        (e) =>
          active &&
          setError(
            e instanceof Error ? e.message : "Could not open this account.",
          ),
      );
    return () => {
      active = false;
    };
  }, [userId, onLoad]);

  const like = async () => {
    if (!page || busy) return;
    setBusy(true);
    setError("");
    try {
      await onFollow(userId);
      const fresh = await onLoad(userId).catch(() => null);
      if (fresh) setPage(fresh);
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not work.");
    } finally {
      setBusy(false);
    }
  };

  if (error && !page) {
    return (
      <Shell navigate={navigate} navActive={navActive}>
        <View
          style={{
            paddingVertical: 60,
            alignItems: "center",
            paddingHorizontal: 20,
          }}
        >
          <Ionicons
            name="alert-circle-outline"
            size={40}
            color={palette.slate}
          />
          <Text
            style={{
              fontFamily: fonts.body,
              fontSize: 14,
              color: palette.slate,
              textAlign: "center",
              marginTop: 12,
            }}
          >
            {error}
          </Text>
        </View>
      </Shell>
    );
  }

  if (!page) {
    return (
      <Shell navigate={navigate} navActive={navActive}>
        <View style={{ paddingVertical: 60, alignItems: "center" }}>
          <ActivityIndicator color={palette.navy} />
        </View>
      </Shell>
    );
  }

  const { user, profile, state } = page;
  const likeStatus = page.like.status;
  const cover = profile.photos[0] || user.avatarUrl || "";
  const extraPhotos = profile.photos.slice(1);
  const postsLocked = !!page.posts?.locked;
  const avatar = cover ? (
    <ZoomPhoto uri={cover} label={`${user.name}'s photo`} onPress={storyStatus !== "none" && userId ? () => openStoriesOf(userId) : undefined}>
      <Image
        source={{ uri: cover }}
        style={{ width: "100%", height: "100%", backgroundColor: palette.paperSand }}
        resizeMode="cover"
        accessibilityLabel={`${user.name}'s photo`}
      />
    </ZoomPhoto>
  ) : (
    <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: palette.paperSand }}>
      <Text style={{ fontFamily: fonts.display, fontSize: 46, color: palette.crimson }}>
        {(user.username || "?").slice(0, 1).toUpperCase()}
      </Text>
    </View>
  );

  return (
    <Shell
      navigate={navigate}
      navActive={navActive}
      username={user.username}
      menu={{
        muted,
        onToggleMute: () => void toggleMute(),
        onReport: accessToken ? () => setReportOpen(true) : undefined,
        onBlock: onBlock ? () => onBlock(userId, user.username) : undefined,
      }}
    >
      {accessToken && (
        <PersonReportSheet
          visible={reportOpen}
          accessToken={accessToken}
          userId={userId}
          name={user.username}
          onClose={() => setReportOpen(false)}
        />
      )}
      <ScrollView
        contentContainerStyle={{
          paddingBottom: 100,
          paddingHorizontal: 12,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={{
            width: "100%",
            maxWidth: MAX_WIDTH,
            alignSelf: "center",
            paddingHorizontal: SIDE_PADDING,
            // The photo starts just under the header, as on your own Profile.
            paddingBottom: 20,
          }}
        >
          {/* Laid out like your own Profile: the same photo ring, name,
              details, hobbies and a row of two buttons - Message and Show my
              family here, where yours has Edit profile and Send to family. */}
          <View style={{ alignItems: "center", marginTop: 4 }}>
            {/* A story up: the story ring replaces the gradient ring, and tapping plays it. */}
            <StoryRing userId={userId} size={116}>
              {storyStatus === "none" ? (
                <LinearGradient
                  colors={[palette.paper, palette.paper]}
                  start={{ x: 0, y: 1 }}
                  end={{ x: 1, y: 0 }}
                  style={{ width: 116, height: 116, borderRadius: 58, padding: 3 }}
                >
                  <View
                    style={{
                      flex: 1,
                      borderRadius: 55,
                      borderWidth: 3,
                      borderColor: palette.paper,
                      overflow: "hidden",
                      backgroundColor: palette.paper,
                    }}
                  >
                    {avatar}
                  </View>
                </LinearGradient>
              ) : (
                <View style={{ width: 116, height: 116, borderRadius: 58, overflow: "hidden" }}>{avatar}</View>
              )}
            </StoryRing>
          </View>

          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              marginTop: 12,
            }}
          >
            <Text
              style={{
                fontFamily: fonts.display,
                fontSize: 28,
                lineHeight: 34,
                color: palette.ink,
                textAlign: "center",
                flexShrink: 1,
              }}
            >
              {user.name}
              {profile.age ? `, ${profile.age}` : ""}
            </Text>
            {profile.verified && <TrustBadge blueTick={profile.blueTick} size={22} />}
          </View>

          {!!(profile.city || profile.profession) && (
            <Text
              style={{
                fontFamily: fonts.body,
                fontSize: 14,
                color: palette.slate,
                textAlign: "center",
                marginTop: 2,
              }}
            >
              {[profile.city, profile.profession].filter(Boolean).join("  ·  ")}
            </Text>
          )}

          {/* Where the two of you stand, and Gun Milan, side by side. */}
          {(likeStatus !== "none" || (!state.self && !!gun)) && (
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                justifyContent: "center",
                alignItems: "center",
                gap: 8,
                marginTop: 10,
              }}
            >
              {likeStatus !== "none" && (
                <View
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 5,
                    borderRadius: radius.pill,
                    backgroundColor: likeStatus === "accepted" ? palette.marigoldTint : palette.paperSand,
                  }}
                >
                  <Text
                    style={{
                      fontFamily: fonts.bodySemi,
                      fontSize: 12,
                      color: likeStatus === "accepted" ? palette.emerald : palette.navy,
                    }}
                  >
                    {likeStatus === "accepted"
                      ? "Matched"
                      : likeStatus === "likes_you"
                        ? "Likes you"
                        : "Pending — waiting for them"}
                  </Text>
                </View>
              )}
              {!state.self && !!gun && <GunBadge gun={gun} userId={userId} name={user.name} />}
            </View>
          )}

          {profile.hobbies.length > 0 && <HobbyRow hobbies={profile.hobbies} />}

          {!state.self && (
            <View style={{ flexDirection: "row", gap: 8, marginTop: 18 }}>
              {likeStatus === "accepted" ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Message ${user.username}`}
                  onPress={() => onMessage(page)}
                  style={[actionButton, { backgroundColor: 'rgba(255,255,255,0.92)', borderWidth: 1, borderColor: 'rgba(30,27,75,0.14)' }]}
                >
                  <Ionicons name="chatbubble" size={16} color={palette.navy} />
                  <Text style={[actionText, { color: palette.navy }]}>Message</Text>
                </Pressable>
              ) : likeStatus === "pending" ? (
                <View style={[actionButton, { backgroundColor: palette.paperSand }]}>
                  <Ionicons name="time-outline" size={16} color={palette.slate} />
                  <Text style={[actionText, { color: palette.slate }]}>Pending</Text>
                </View>
              ) : (
                <PressScale
                  accessibilityRole="button"
                  accessibilityLabel={
                    likeStatus === "likes_you"
                      ? `Accept ${user.username} and open a chat`
                      : `Like ${user.username}`
                  }
                  disabled={busy}
                  onPress={() => void like()}
                  containerStyle={{ flex: 1 }}
                  style={[actionButton, { backgroundColor: palette.crimson, opacity: busy ? 0.6 : 1 }]}
                >
                  {busy ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <GlowPulse color={palette.crimson} radius={radius.pill} spread={1.12} />
                      <HeartBeat>
                        <Ionicons name="heart" size={16} color="#FFFFFF" />
                      </HeartBeat>
                      <Text style={[actionText, { color: "#FFFFFF" }]}>
                        {likeStatus === "likes_you" ? "Accept" : "Like"}
                      </Text>
                    </>
                  )}
                </PressScale>
              )}

              {likeStatus !== "accepted" && page.canMessage && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Message ${user.username}`}
                  onPress={() => onMessage(page)}
                  style={[actionButton, { backgroundColor: 'rgba(255,255,255,0.92)', borderWidth: 1, borderColor: 'rgba(30,27,75,0.14)' }]}
                >
                  <Ionicons name="chatbubble" size={16} color={palette.navy} />
                  <Text style={[actionText, { color: palette.navy }]}>Message</Text>
                </Pressable>
              )}

              {likeStatus === "accepted" && family.available && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Share this profile"
                  disabled={family.busy}
                  onPress={() => void family.share()}
                  style={[actionButton, { backgroundColor: palette.paper, borderWidth: 1.5, borderColor: palette.navy }]}
                >
                  <Ionicons name="people" size={16} color={palette.navy} />
                  <Text style={[actionText, { color: palette.navy }]}>Share profile</Text>
                </Pressable>
              )}
            </View>
          )}

          {(!!profile.about || !!profile.link) && (
            <Reveal delay={60} style={{ marginTop: 24 }}>
              <View style={{ paddingHorizontal: 4, gap: 8 }}>
                <Text style={{ fontFamily: fonts.display, fontSize: typeScale.section, color: palette.ink }}>About</Text>
                {!!profile.about && (
                  <Text style={{ fontFamily: fonts.body, fontSize: 15, color: palette.inkSoft, lineHeight: 22 }}>
                    {profile.about}
                  </Text>
                )}
                {!!profile.link && !!profile.linkTitle && (
                  <Text style={{ fontFamily: fonts.bodyBold, fontSize: 14, color: palette.ink }}>{profile.linkTitle}</Text>
                )}
                {!!profile.link && (
                  <Text
                    accessibilityRole="link"
                    onPress={() => void Linking.openURL(String(profile.link))}
                    style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: palette.navy }}
                  >
                    {String(profile.link).replace(/^https?:\/\//, "")}
                  </Text>
                )}
              </View>
            </Reveal>
          )}

          {!!profile.intent && (
            <Reveal delay={120}>
              <IntentSection input={profile.intent} />
            </Reveal>
          )}

          {extraPhotos.length > 0 && (
            <View style={{ marginTop: 24 }}>
              <Text
                style={{
                  fontFamily: fonts.display,
                  fontSize: typeScale.section,
                  color: palette.ink,
                  marginBottom: 12,
                }}
              >
                Photos
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {extraPhotos.map((uri) => (
                  <Image
                    key={uri}
                    source={{ uri }}
                    style={{
                      width: "31.5%",
                      aspectRatio: 1,
                      borderRadius: radius.md,
                      backgroundColor: palette.paperSand,
                    }}
                    resizeMode="cover"
                  />
                ))}
              </View>
            </View>
          )}

          <View style={{ marginTop: 24 }}>
            <Text
              style={{
                fontFamily: fonts.display,
                fontSize: typeScale.section,
                color: palette.ink,
                marginBottom: 12,
              }}
            >
              Posts
              {postsLocked ? "  🔒" : ""}
            </Text>
            {/* Locked for a private account until you match - checked on the
                server too, not just hidden here. */}
            <PostsSection accessToken={accessToken} userId={userId} isOwner={state.self} />
          </View>

          {!state.self && likeStatus !== "accepted" && !page.canMessage && (
            <View
              style={{
                marginTop: 24,
                padding: 16,
                borderRadius: radius.lg,
                backgroundColor: palette.paperSand,
                alignItems: "center",
                gap: 8,
              }}
            >
              <Ionicons
                name="lock-closed-outline"
                size={26}
                color={palette.navy}
              />
              <Text
                style={{
                  fontFamily: fonts.display,
                  fontSize: typeScale.section,
                  color: palette.ink,
                  textAlign: "center",
                }}
              >
                {page.messageBlockedReason === "blocked"
                  ? "You cannot message this account"
                  : "Chat opens on a match"}
              </Text>
              <Text
                style={{
                  fontFamily: fonts.body,
                  fontSize: 13,
                  color: palette.slate,
                  textAlign: "center",
                  lineHeight: 19,
                  maxWidth: 360,
                }}
              >
                {page.messageBlockedReason === "blocked"
                  ? "Messaging is unavailable between your accounts."
                  : likeStatus === "pending"
                    ? `${user.username} has your like. The chat opens if they like you back.`
                    : likeStatus === "likes_you"
                      ? `${user.username} liked you. Accept and the chat opens for both of you.`
                      : `Like ${user.username}. If they like you back, the chat opens for both of you.`}
              </Text>
            </View>
          )}

          {!!error && (
            <Text
              accessibilityRole="alert"
              style={{
                fontFamily: fonts.body,
                fontSize: 13,
                color: palette.crimson,
                textAlign: "center",
                marginTop: 12,
              }}
            >
              {error}
            </Text>
          )}
        </View>
        {!state.self && (
          <Text
            accessibilityRole="button"
            accessibilityLabel={muted ? "Unmute this account" : "Mute this account"}
            onPress={() => void toggleMute()}
            style={{ alignSelf: "center", marginTop: 24, marginBottom: 12, fontFamily: fonts.bodySemi, fontSize: 13, color: palette.slate }}
          >
            {muted ? "Unmute" : "Mute"} {user.username}
          </Text>
        )}
      </ScrollView>
    </Shell>
  );
}

/** Report this person. It goes to the same safety review as any other report, and they are not told. */
function PersonReportSheet({
  visible,
  accessToken,
  userId,
  name,
  onClose,
}: {
  visible: boolean;
  accessToken: string;
  userId: string;
  name: string;
  onClose: () => void;
}) {
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (visible) {
      setDone(false);
      setError("");
    }
  }, [visible]);

  const report = async (reason: string) => {
    setError("");
    try {
      const result = await safetyApi.report(accessToken, userId, reason, `Profile of ${name}`, `report-${Date.now()}`);
      // The safety API answers instead of throwing; a refusal is a failure.
      if (!result?.saved) throw new Error(result?.error || "Could not send that report.");
      setDone(true);
    } catch (e: any) {
      setError(e?.message || "Could not send that report.");
    }
  };

  return (
    <Sheet visible={visible} title="Report" onClose={onClose}>
      {done ? (
        <View style={{ alignItems: "center", padding: 28, gap: 8 }}>
          <Ionicons name="flag-outline" size={44} color={palette.navy} />
          <Text style={{ fontFamily: fonts.bodyBold, fontSize: 16, color: palette.ink }}>Thanks for telling us</Text>
          <Text style={{ fontFamily: fonts.body, fontSize: 13, color: palette.slate, textAlign: "center" }}>
            Our team will look at this profile. They will not know who reported it.
          </Text>
        </View>
      ) : (
        <View style={{ paddingVertical: 6 }}>
          <Text style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: palette.ink, paddingHorizontal: 16, paddingVertical: 10 }}>
            Why are you reporting this profile?
          </Text>
          {REPORT_REASONS.map((reason) => (
            <Pressable
              key={reason}
              accessibilityRole="button"
              accessibilityLabel={reason}
              onPress={() => void report(reason)}
              style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, minHeight: 50, borderTopWidth: 1, borderTopColor: palette.rule }}
            >
              <Text style={{ flex: 1, fontFamily: fonts.body, fontSize: 15, color: palette.ink }}>{reason}</Text>
              <Ionicons name="chevron-forward" size={18} color={palette.slate} />
            </Pressable>
          ))}
          {!!error && (
            <Text style={{ color: palette.crimson, fontFamily: fonts.body, fontSize: 13, textAlign: "center", padding: 10 }}>{error}</Text>
          )}
        </View>
      )}
    </Sheet>
  );
}

/** One row of the three-dot menu: Mute, Report, Block, Cancel. */
function MenuRow({ label, danger, onPress }: { label: string; danger?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{ minHeight: 52, justifyContent: "center", paddingHorizontal: 20 }}
    >
      <Text style={{ fontFamily: danger ? fonts.bodySemi : fonts.body, fontSize: 15, color: danger ? palette.crimson : palette.ink }}>{label}</Text>
    </Pressable>
  );
}

function Shell({
  children,
  navigate,
  navActive,
  username = "",
  menu,
}: {
  children: React.ReactNode;
  navigate: (screen: any) => void;
  navActive: string;
  /** Shown in the middle of the top bar, as on Instagram. */
  username?: string;
  /** The three dots: mute, and report or block. Left out while the page loads. */
  menu?: { muted: boolean; onToggleMute: () => void; onReport?: () => void; onBlock?: () => void };
}) {
  const navInset = useNavInset();
  const [more, setMore] = useState(false);
  // The menu, or the "Block?" question before blocking.
  const [view, setView] = useState<"menu" | "block">("menu");
  return (
    // One full-screen background in the app's cream, the same as your own Profile.
    <View style={{ flex: 1, backgroundColor: palette.paperBase }}>
      <SafeAreaView style={{ flex: 1, paddingLeft: navInset.paddingLeft }}>
        <View
          style={{
            width: "100%",
            maxWidth: MAX_WIDTH,
            alignSelf: "center",
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            paddingHorizontal: 12 + SIDE_PADDING,
            // Lined up with your own Profile's top bar.
            paddingTop: 12,
            paddingBottom: 4,
          }}
        >
          {/* Instagram's top bar: the username in the middle, the three dots on the right. */}
          <View style={{ width: 36 }} />
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={{ flex: 1, textAlign: "center", fontFamily: fonts.bodyBold, fontSize: 17, color: palette.ink }}
          >
            {username}
          </Text>
          {menu ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="More options"
              hitSlop={12}
              onPress={() => setMore(true)}
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: palette.paper,
                borderWidth: 1,
                borderColor: palette.rule,
                justifyContent: "center",
                alignItems: "center",
              }}
            >
              <Ionicons name="ellipsis-horizontal" size={18} color={palette.ink} />
            </Pressable>
          ) : (
            <View style={{ width: 36 }} />
          )}
        </View>
        {menu && (
          <Sheet
            visible={more}
            title={view === "block" ? `Block ${username}?` : username ? `@${username}` : "Options"}
            onClose={() => {
              setMore(false);
              setView("menu");
            }}
          >
            {view === "menu" ? (
              <View style={{ paddingVertical: 6 }}>
                <MenuRow
                  label={`${menu.muted ? "Unmute" : "Mute"} ${username}`}
                  onPress={() => {
                    setMore(false);
                    menu.onToggleMute();
                  }}
                />
                {menu.onReport && (
                  <MenuRow
                    label="Report"
                    danger
                    onPress={() => {
                      setMore(false);
                      menu.onReport?.();
                    }}
                  />
                )}
                {menu.onBlock && <MenuRow label={`Block ${username}`} danger onPress={() => setView("block")} />}
                <MenuRow label="Cancel" onPress={() => setMore(false)} />
              </View>
            ) : (
              <View style={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 18, gap: 14 }}>
                <Text style={{ fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: palette.ink }}>
                  They will be hidden from your matches, likes and chats. They will not be notified.
                </Text>
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Back"
                    onPress={() => setView("menu")}
                    style={{ flex: 1, alignItems: "center", justifyContent: "center", minHeight: 46, borderRadius: 999, backgroundColor: palette.paperSand }}
                  >
                    <Text style={{ fontFamily: fonts.bodySemi, fontSize: 15, color: palette.ink }}>Back</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Block ${username}`}
                    onPress={() => {
                      setMore(false);
                      setView("menu");
                      menu.onBlock?.();
                    }}
                    style={{ flex: 1, alignItems: "center", justifyContent: "center", minHeight: 46, borderRadius: 999, backgroundColor: palette.crimson }}
                  >
                    <Text style={{ fontFamily: fonts.bodySemi, fontSize: 15, color: "#FFFFFF" }}>Block</Text>
                  </Pressable>
                </View>
              </View>
            )}
          </Sheet>
        )}
        {children}
        <BottomNav active={navActive} navigate={navigate} />
      </SafeAreaView>
    </View>
  );
}
