import { useState } from "react";
import { Image, Pressable, ScrollView, Text, View } from "react-native";
import { GlassCard } from "../../../components/GlassCard";
import { PressScale, SpinRing } from "../../../components/motion";
import { TrustBadge } from "../../../components/TrustBadge";
import { profileApi } from "../../../api/profileApi";
import type { Match } from "../../../data";
import { fonts, palette, radius } from "../../../theme";
import { Sheet } from "../../posts/PostSheets";

/**
 * Members whose boost is running right now, on a full-width frosted-glass
 * card: same avatar, same tap to open. "See all" lists every live boost (up
 * to 50). Renders nothing when nobody is boosted.
 */
export function BoostedRow({
  members,
  onOpen,
  accessToken,
}: {
  members: Match[];
  onOpen: (match: Match) => void;
  accessToken?: string;
}) {
  const [allOpen, setAllOpen] = useState(false);
  const [all, setAll] = useState<Match[] | null>(null);
  const [allError, setAllError] = useState("");
  if (members.length === 0) return null;

  const openAll = async () => {
    setAllOpen(true);
    if (!accessToken) return;
    setAllError("");
    try {
      const res = await profileApi.boostedMembers(accessToken, 50);
      setAll((res.matches ?? []) as Match[]);
    } catch (e: any) {
      setAllError(e?.message || "Could not load the list.");
    }
  };

  const livePill = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 10,
          paddingVertical: 4,
          borderRadius: radius.pill,
          backgroundColor: "rgba(255,255,255,0.7)",
          borderWidth: 1,
          borderColor: "rgba(255,255,255,0.95)",
        }}
      >
        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: palette.crimson }} />
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 12, color: palette.ink }}>{members.length} live</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="See all boosted members" hitSlop={8} onPress={() => void openAll()}>
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, color: palette.crimson }}>See all</Text>
      </Pressable>
    </View>
  );

  const listed = all ?? members;

  return (
    <GlassCard title="Boosted members" right={livePill} flush style={{ marginHorizontal: -20, marginBottom: 0 }}>
      <Text style={{ fontFamily: fonts.body, fontSize: 12, color: palette.slate, marginTop: -6 }}>Boosted right now, shown first</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, paddingRight: 4 }}
      >
        {members.map((member) => {
          const firstName = String(member.name || "").split(" ")[0] ?? "";
          return (
            <PressScale
              key={member.id}
              accessibilityRole="button"
              accessibilityLabel={`Open ${member.name}'s profile, boosted`}
              onPress={() => onOpen(member)}
              style={{ width: 56, alignItems: "center", gap: 4 }}
            >
              <View>
                <SpinRing size={54} spin={false}>
                  {member.photo ? (
                    <Image source={{ uri: member.photo }} style={{ width: "100%", height: "100%", backgroundColor: palette.paperSand }} />
                  ) : (
                    <View style={{ width: "100%", height: "100%", backgroundColor: palette.paperSand, alignItems: "center", justifyContent: "center" }}>
                      <Text style={{ fontFamily: fonts.display, fontSize: 18, color: palette.navy }}>{firstName.charAt(0)}</Text>
                    </View>
                  )}
                </SpinRing>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 2, maxWidth: 56 }}>
                <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: fonts.bodySemi, fontSize: 12, color: palette.ink }}>
                  {firstName}
                </Text>
                {member.verified && <TrustBadge blueTick={member.blueTick} size={11} />}
              </View>
            </PressScale>
          );
        })}
      </ScrollView>

      <Sheet visible={allOpen} title={`Boosted now (${listed.length})`} onClose={() => setAllOpen(false)}>
        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ paddingVertical: 6 }}>
          {!!allError && (
            <Text style={{ color: palette.crimson, fontFamily: fonts.body, fontSize: 13, textAlign: "center", padding: 12 }}>{allError}</Text>
          )}
          {listed.map((member) => (
            <Pressable
              key={member.id}
              accessibilityRole="button"
              accessibilityLabel={`Open ${member.name}'s profile, boosted`}
              onPress={() => {
                setAllOpen(false);
                onOpen(member);
              }}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 20, minHeight: 64 }}
            >
              {member.photo ? (
                <Image source={{ uri: member.photo }} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: palette.paperSand }} />
              ) : (
                <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: palette.paperSand, alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ fontFamily: fonts.display, fontSize: 18, color: palette.navy }}>{String(member.name || "?").charAt(0)}</Text>
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ fontFamily: fonts.bodySemi, fontSize: 15, color: palette.ink }}>
                  {member.name}
                  {member.age ? `, ${member.age}` : ""}
                </Text>
                {!!member.city && (
                  <Text numberOfLines={1} style={{ fontFamily: fonts.body, fontSize: 12, color: palette.slate }}>{member.city}</Text>
                )}
              </View>
              {member.verified && <TrustBadge blueTick={member.blueTick} size={14} />}
            </Pressable>
          ))}
          {all !== null && all.length === 0 && (
            <Text style={{ color: palette.slate, fontFamily: fonts.body, fontSize: 13, textAlign: "center", padding: 16 }}>Nobody is boosted right now.</Text>
          )}
        </ScrollView>
      </Sheet>
    </GlassCard>
  );
}
