import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

type RenderTabArgs = {
  id: string;
  isActive: boolean;
  onPress: () => void;
};

type TabViewContextValue = {
  activeTab: string;
  setActiveTab: (id: string) => void;
  tabs: string[];
  registerTab: (id: string) => void;
  unregisterTab: (id: string) => void;
};

type TabViewProps = {
  defaultTab: string;
  children: ReactNode;
};

type TabListProps = {
  children: ReactNode;
};

type TabProps = {
  id: string;
  children?: ReactNode;
  renderTab?: (args: RenderTabArgs) => ReactNode;
};

type PanelProps = {
  id: string;
  children: ReactNode;
};

const TabViewContext = createContext<TabViewContextValue | null>(null);

function TabViewRoot({ defaultTab, children }: TabViewProps) {
  const [activeTab, setActiveTab] = useState(defaultTab);
  const [tabs, setTabs] = useState<string[]>([]);

  const registerTab = useCallback((id: string) => {
    setTabs((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }, []);

  const unregisterTab = useCallback((id: string) => {
    setTabs((prev) => prev.filter((tabId) => tabId !== id));
  }, []);

  useEffect(() => {
    if (tabs.length === 0) {
      return;
    }

    if (!tabs.includes(activeTab)) {
      setActiveTab(tabs[0]);
    }
  }, [activeTab, tabs]);

  const value = useMemo(
    () => ({
      activeTab,
      setActiveTab,
      tabs,
      registerTab,
      unregisterTab,
    }),
    [activeTab, registerTab, tabs, unregisterTab],
  );

  return <TabViewContext.Provider value={value}>{children}</TabViewContext.Provider>;
}

function TabList({ children }: TabListProps) {
  return <View style={styles.tabList}>{children}</View>;
}

function Tab({ id, children, renderTab }: TabProps) {
  const { activeTab, setActiveTab, registerTab, unregisterTab } = useTabView();

  useEffect(() => {
    registerTab(id);
    return () => unregisterTab(id);
  }, [id, registerTab, unregisterTab]);

  const onPress = useCallback(() => {
    setActiveTab(id);
  }, [id, setActiveTab]);

  const isActive = activeTab === id;

  if (renderTab) {
    return <>{renderTab({ id, isActive, onPress })}</>;
  }

  return (
    <Pressable onPress={onPress} style={[styles.tabButton, isActive && styles.tabButtonActive]}>
      {typeof children === "string" ? (
        <Text style={[styles.tabLabel, isActive && styles.tabLabelActive]}>{children}</Text>
      ) : (
        children
      )}
    </Pressable>
  );
}

function Panel({ id, children }: PanelProps) {
  const { activeTab } = useTabView();

  if (activeTab !== id) {
    return null;
  }

  return <View style={styles.panel}>{children}</View>;
}

type TabViewComponent = typeof TabViewRoot & {
  TabList: typeof TabList;
  Tab: typeof Tab;
  Panel: typeof Panel;
};

export function useTabView() {
  const context = useContext(TabViewContext);
  if (!context) {
    throw new Error("useTabView must be used within a TabView");
  }
  return context;
}

export const TabView = Object.assign(TabViewRoot, {
  TabList,
  Tab,
  Panel,
}) as TabViewComponent;

const styles = StyleSheet.create({
  tabList: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 12,
  },
  tabButton: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "#f3f4f6",
  },
  tabButtonActive: {
    borderColor: "#0f766e",
    backgroundColor: "#ccfbf1",
  },
  tabLabel: {
    color: "#374151",
    fontSize: 14,
    fontWeight: "600",
  },
  tabLabelActive: {
    color: "#134e4a",
  },
  panel: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 12,
    padding: 12,
    backgroundColor: "#ffffff",
  },
});
