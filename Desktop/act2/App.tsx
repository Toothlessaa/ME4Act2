import React from "react";
import { Pressable, SafeAreaView, StyleSheet, Text, View } from "react-native";
import { TabView, useTabView } from "./src/components/TabView";

function CustomTabButton({
  active,
  onPress,
  icon,
  label,
}: {
  active: boolean;
  onPress: () => void;
  icon: string;
  label: string;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.tabChip, active && styles.tabChipActive]}>
      <Text style={styles.tabChipIcon}>{icon}</Text>
      <Text style={[styles.tabChipLabel, active && styles.tabChipLabelActive]}>{label}</Text>
    </Pressable>
  );
}

function TabStatusBar() {
  const { activeTab, setActiveTab, tabs } = useTabView();

  return (
    <View style={styles.statusBar}>
      <Text style={styles.statusText}>Active: {activeTab}</Text>
      <Text style={styles.statusText}>Tabs: {tabs.length}</Text>
      <Pressable onPress={() => setActiveTab("settings")} style={styles.statusButton}>
        <Text style={styles.statusButtonText}>Go Settings</Text>
      </Pressable>
    </View>
  );
}

function FileRow({ name, detail, color = "#0ea5e9" }: { name: string; detail: string; color?: string }) {
  return (
    <View style={styles.fileRow}>
      <View style={[styles.fileDot, { backgroundColor: color }]} />
      <View>
        <Text style={styles.fileName}>{name}</Text>
        <Text style={styles.fileDetail}>{detail}</Text>
      </View>
    </View>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metricCard}>
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

function HomeContent() {
  return (
    <View style={styles.panelBody}>
      <View style={styles.pageHeaderCard}>
        <Text style={styles.pageTitle}>Home</Text>
        <Text style={styles.pageSubtitle}>Good morning, Alexis. You have 4 files awaiting review.</Text>
      </View>

      <View style={styles.metricsRow}>
        <MetricCard label="Total Files" value="248" />
        <MetricCard label="Shared Today" value="19" />
        <MetricCard label="Pending" value="4" />
      </View>

      <Text style={styles.panelTitle}>Recent Uploads</Text>
      <FileRow name="Q1-report.pdf" detail="2.3 MB - Edited 2h ago" color="#0284c7" />
      <FileRow name="brand-assets.zip" detail="14.8 MB - Edited yesterday" color="#0f766e" />
      <FileRow name="meeting-notes.docx" detail="184 KB - Edited 3d ago" color="#9333ea" />
    </View>
  );
}

function ProfileContent() {
  return (
    <View style={styles.panelBody}>
      <View style={styles.profileCard}>
        <View style={styles.avatarCircle}>
          <Text style={styles.avatarText}>A</Text>
        </View>
        <View>
          <Text style={styles.profileName}>Alexis Rivera</Text>
          <Text style={styles.profileRole}>Product Designer - Pro Plan</Text>
        </View>
      </View>

      <View style={styles.metricsRow}>
        <MetricCard label="Projects" value="12" />
        <MetricCard label="Collaborators" value="37" />
        <MetricCard label="Comments" value="128" />
      </View>

      <Text style={styles.panelTitle}>Shared With You</Text>
      <FileRow name="Roadmap 2026.pptx" detail="Shared by Maya - 1h ago" color="#f59e0b" />
      <FileRow name="Campaign budget.xlsx" detail="Shared by Team Finance - 6h ago" color="#0284c7" />
      <FileRow name="UI Kit.fig" detail="Shared by Design Team - yesterday" color="#22c55e" />
    </View>
  );
}

function SettingsContent() {
  return (
    <View style={styles.panelBody}>
      <View style={styles.pageHeaderCard}>
        <Text style={styles.pageTitle}>Settings</Text>
        <Text style={styles.pageSubtitle}>Manage your account, sync, and notifications.</Text>
      </View>

      <Text style={styles.panelTitle}>Preferences</Text>
      <View style={styles.settingRow}>
        <Text style={styles.settingTitle}>Push Notifications</Text>
        <Text style={styles.settingState}>Enabled</Text>
      </View>
      <View style={styles.settingRow}>
        <Text style={styles.settingTitle}>Auto Backup</Text>
        <Text style={styles.settingState}>Daily</Text>
      </View>
      <View style={styles.settingRow}>
        <Text style={styles.settingTitle}>2FA Security</Text>
        <Text style={styles.settingState}>On</Text>
      </View>

      <Text style={styles.panelTitle}>Storage</Text>
      <Text style={styles.storageText}>72% used of 100 GB</Text>
      <View style={styles.storageTrack}>
        <View style={styles.storageFill} />
      </View>

      <Text style={styles.panelTitle}>Quick Actions</Text>
      <View style={styles.actionsRow}>
        <Pressable style={styles.actionButton}>
          <Text style={styles.actionButtonText}>Upgrade Plan</Text>
        </Pressable>
        <Pressable style={[styles.actionButton, styles.actionButtonGhost]}>
          <Text style={[styles.actionButtonText, styles.actionButtonGhostText]}>Manage Sync</Text>
        </Pressable>
      </View>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.hero}>
        <Text style={styles.appName}>FileFlow</Text>
        <Text style={styles.subtitle}>All your files, organized and ready.</Text>
      </View>

      <TabView defaultTab="home">
        <TabStatusBar />

        <TabView.TabList>
          <TabView.Tab
            id="home"
            renderTab={({ isActive, onPress }) => (
              <CustomTabButton active={isActive} onPress={onPress} icon="🏠" label="Home" />
            )}
          />

          <TabView.Tab
            id="profile"
            renderTab={({ isActive, onPress }) => (
              <CustomTabButton active={isActive} onPress={onPress} icon="👤" label="Profile" />
            )}
          />

          <TabView.Tab
            id="settings"
            renderTab={({ isActive, onPress }) => (
              <CustomTabButton active={isActive} onPress={onPress} icon="⚙️" label="Settings" />
            )}
          />
        </TabView.TabList>

        <TabView.Panel id="home">
          <HomeContent />
        </TabView.Panel>

        <TabView.Panel id="profile">
          <ProfileContent />
        </TabView.Panel>

        <TabView.Panel id="settings">
          <SettingsContent />
        </TabView.Panel>
      </TabView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#f3f6fb",
    padding: 16,
    gap: 12,
  },
  hero: {
    backgroundColor: "#0f172a",
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 3,
  },
  appName: {
    fontSize: 24,
    fontWeight: "800",
    color: "#f8fafc",
  },
  subtitle: {
    fontSize: 13,
    color: "#cbd5e1",
  },
  statusBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: "#e2e8f0",
  },
  statusText: {
    color: "#334155",
    fontSize: 12,
    fontWeight: "600",
  },
  statusButton: {
    marginLeft: "auto",
    backgroundColor: "#0f172a",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  statusButtonText: {
    color: "#f8fafc",
    fontSize: 11,
    fontWeight: "700",
  },
  tabChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "#dbe4ef",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "#f8fafc",
  },
  tabChipActive: {
    borderColor: "#0f766e",
    backgroundColor: "#e6fffa",
  },
  tabChipIcon: {
    fontSize: 16,
  },
  tabChipLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: "#475569",
  },
  tabChipLabelActive: {
    color: "#115e59",
  },
  panelBody: {
    gap: 10,
  },
  pageHeaderCard: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 14,
    padding: 12,
    gap: 4,
  },
  pageTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#0f172a",
  },
  pageSubtitle: {
    fontSize: 13,
    color: "#64748b",
  },
  panelTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#1e293b",
  },
  metricsRow: {
    flexDirection: "row",
    gap: 8,
  },
  metricCard: {
    flex: 1,
    borderRadius: 12,
    padding: 10,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    gap: 2,
  },
  metricValue: {
    fontSize: 18,
    fontWeight: "800",
    color: "#0f172a",
  },
  metricLabel: {
    fontSize: 11,
    color: "#64748b",
    fontWeight: "600",
  },
  profileCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 14,
    padding: 12,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  avatarCircle: {
    width: 42,
    height: 42,
    borderRadius: 999,
    backgroundColor: "#0f766e",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    color: "#f8fafc",
    fontSize: 18,
    fontWeight: "800",
  },
  profileName: {
    fontSize: 15,
    fontWeight: "700",
    color: "#0f172a",
  },
  profileRole: {
    fontSize: 12,
    color: "#64748b",
  },
  fileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    padding: 10,
  },
  fileDot: {
    width: 10,
    height: 10,
    borderRadius: 999,
    backgroundColor: "#0ea5e9",
  },
  fileName: {
    fontSize: 14,
    fontWeight: "700",
    color: "#0f172a",
  },
  fileDetail: {
    color: "#475569",
    fontSize: 12,
  },
  storageText: {
    fontSize: 13,
    color: "#475569",
  },
  settingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  settingTitle: {
    fontSize: 13,
    color: "#334155",
    fontWeight: "600",
  },
  settingState: {
    fontSize: 12,
    color: "#0f766e",
    fontWeight: "700",
  },
  storageTrack: {
    width: "100%",
    height: 12,
    borderRadius: 999,
    backgroundColor: "#e2e8f0",
    overflow: "hidden",
  },
  storageFill: {
    width: "72%",
    height: "100%",
    backgroundColor: "#0f766e",
  },
  actionsRow: {
    flexDirection: "row",
    gap: 8,
  },
  actionButton: {
    borderRadius: 10,
    backgroundColor: "#0f172a",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  actionButtonGhost: {
    backgroundColor: "#e2e8f0",
  },
  actionButtonText: {
    color: "#f8fafc",
    fontSize: 12,
    fontWeight: "700",
  },
  actionButtonGhostText: {
    color: "#1e293b",
  },
});
