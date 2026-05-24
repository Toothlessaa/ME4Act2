import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme, borderRadius, spacing, MODAL_BACKDROP_COLOR, MODAL_SURFACE_SHADOW } from '../../theme';
import LoadingSkeleton from '../LoadingSkeleton';
import { useAuth } from '../../context/AuthContext';
import {
  getRightRailTasks,
  isValidDateKey,
  parseDateKey,
  type RightRailTask,
  setRightRailTasks,
  toDateKey,
} from '../../services/WebRightRailTasksStore';

type TaskFilter = 'all' | 'open' | 'done';

const DAY_IN_MS = 24 * 60 * 60 * 1000;
const WEEKDAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;

const FILTER_OPTIONS: Array<{ value: TaskFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'done', label: 'Done' },
];

const formatCreatedDate = (createdAt: string): string => {
  const parsed = new Date(createdAt);
  if (Number.isNaN(parsed.getTime())) {
    return 'Recently';
  }

  return parsed.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
};

const formatDateKeyLabel = (dateKey: string): string => {
  const parsed = parseDateKey(dateKey);
  if (!parsed) {
    return dateKey;
  }

  return parsed.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
};

const startOfMonth = (date: Date): Date => {
  return new Date(date.getFullYear(), date.getMonth(), 1);
};

const isSameDay = (left: Date, right: Date): boolean => {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  );
};

const isSameMonth = (left: Date, right: Date): boolean => {
  return left.getFullYear() === right.getFullYear() && left.getMonth() === right.getMonth();
};

const formatMonthLabel = (date: Date): string => {
  return date.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
};

const buildMonthGrid = (monthDate: Date): Date[] => {
  const firstDay = startOfMonth(monthDate);
  const firstDayOffset = firstDay.getDay();
  const gridStartDate = new Date(firstDay.getFullYear(), firstDay.getMonth(), 1 - firstDayOffset);

  return Array.from({ length: 42 }, (_, index) => {
    return new Date(gridStartDate.getFullYear(), gridStartDate.getMonth(), gridStartDate.getDate() + index);
  });
};

export const WebRightRailTasks: React.FC = () => {
  const { theme } = useTheme();
  const { user } = useAuth();

  const [draftTitle, setDraftTitle] = useState('');
  const [draftDueDateKey, setDraftDueDateKey] = useState(() => toDateKey(new Date()));
  const [isDatePickerVisible, setIsDatePickerVisible] = useState(false);
  const [pickerMonthDate, setPickerMonthDate] = useState(() => startOfMonth(new Date()));
  const [tasks, setTasks] = useState<RightRailTask[]>([]);
  const [filter, setFilter] = useState<TaskFilter>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [hasHydrated, setHasHydrated] = useState(false);

  useEffect(() => {
    let isMounted = true;

    setIsLoading(true);
    setHasHydrated(false);

    getRightRailTasks(user?.email)
      .then((loadedTasks) => {
        if (!isMounted) {
          return;
        }
        setTasks(loadedTasks);
      })
      .finally(() => {
        if (!isMounted) {
          return;
        }
        setIsLoading(false);
        setHasHydrated(true);
      });

    return () => {
      isMounted = false;
    };
  }, [user?.email]);

  useEffect(() => {
    if (!hasHydrated) {
      return;
    }

    setRightRailTasks(tasks, user?.email).catch(() => {
      // Ignore storage write failures and keep in-memory tasks.
    });
  }, [hasHydrated, tasks, user?.email]);

  const openCount = useMemo(() => tasks.filter((entry) => !entry.done).length, [tasks]);
  const completedCount = useMemo(() => tasks.filter((entry) => entry.done).length, [tasks]);

  const visibleTasks = useMemo(() => {
    const sorted = [...tasks].sort((left, right) => {
      if (left.done !== right.done) {
        return left.done ? 1 : -1;
      }

      const leftDueAt = parseDateKey(left.dueDateKey)?.getTime() || Number.MAX_SAFE_INTEGER;
      const rightDueAt = parseDateKey(right.dueDateKey)?.getTime() || Number.MAX_SAFE_INTEGER;
      if (leftDueAt !== rightDueAt) {
        return leftDueAt - rightDueAt;
      }

      return new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();
    });

    if (filter === 'open') {
      return sorted.filter((entry) => !entry.done);
    }

    if (filter === 'done') {
      return sorted.filter((entry) => entry.done);
    }

    return sorted;
  }, [filter, tasks]);

  const normalizedDraftDueDateKey = draftDueDateKey.trim();
  const isDueDateValid = isValidDateKey(normalizedDraftDueDateKey);
  const selectedDraftDueDate = useMemo(
    () => parseDateKey(normalizedDraftDueDateKey),
    [normalizedDraftDueDateKey]
  );
  const pickerDates = useMemo(() => buildMonthGrid(pickerMonthDate), [pickerMonthDate]);
  const isAddDisabled = draftTitle.trim().length === 0 || !isDueDateValid;

  const dueDateButtonLabel = isDueDateValid ? `Due ${formatDateKeyLabel(normalizedDraftDueDateKey)}` : 'Pick due date';

  const setDraftDueDateFromOffset = useCallback((dayOffset: number) => {
    const nextDate = new Date(Date.now() + dayOffset * DAY_IN_MS);
    setDraftDueDateKey(toDateKey(nextDate));
    setPickerMonthDate(startOfMonth(nextDate));
  }, []);

  const handleOpenDatePicker = useCallback(() => {
    const seedDate = selectedDraftDueDate || new Date();
    setPickerMonthDate(startOfMonth(seedDate));
    setIsDatePickerVisible(true);
  }, [selectedDraftDueDate]);

  const handleSelectDateFromPicker = useCallback((date: Date) => {
    setDraftDueDateKey(toDateKey(date));
    setPickerMonthDate(startOfMonth(date));
    setIsDatePickerVisible(false);
  }, []);

  const handlePickerPreviousMonth = useCallback(() => {
    setPickerMonthDate((previous) => new Date(previous.getFullYear(), previous.getMonth() - 1, 1));
  }, []);

  const handlePickerNextMonth = useCallback(() => {
    setPickerMonthDate((previous) => new Date(previous.getFullYear(), previous.getMonth() + 1, 1));
  }, []);

  const handleAddTask = useCallback(() => {
    const normalizedTitle = draftTitle.trim();
    if (!normalizedTitle || !isValidDateKey(normalizedDraftDueDateKey)) {
      return;
    }

    const createdAt = new Date().toISOString();

    setTasks((previous) => [
      {
        id: `${createdAt}-${Math.random().toString(16).slice(2, 8)}`,
        title: normalizedTitle,
        done: false,
        createdAt,
        dueDateKey: normalizedDraftDueDateKey,
      },
      ...previous,
    ]);
    setDraftTitle('');
  }, [draftTitle, normalizedDraftDueDateKey]);

  const handleToggleTask = useCallback((taskId: string) => {
    setTasks((previous) => {
      return previous.map((entry) => {
        if (entry.id !== taskId) {
          return entry;
        }

        return {
          ...entry,
          done: !entry.done,
        };
      });
    });
  }, []);

  const handleDeleteTask = useCallback((taskId: string) => {
    setTasks((previous) => previous.filter((entry) => entry.id !== taskId));
  }, []);

  const handleClearCompleted = useCallback(() => {
    setTasks((previous) => previous.filter((entry) => !entry.done));
  }, []);

  return (
    <View
      style={[
        styles.panel,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
        },
      ]}
    >
      <View style={[styles.panelHeader, { borderBottomColor: theme.colors.divider }]}> 
        <View>
          <Text style={[styles.panelTitle, { color: theme.colors.text }]}>Tasks</Text>
          <Text style={[styles.panelSubtitle, { color: theme.colors.textSecondary }]}>Track what you need to finish</Text>
        </View>

        <View style={[styles.countBadge, { backgroundColor: theme.colors.successLight }]}> 
          <Text style={[styles.countBadgeText, { color: theme.colors.primary }]}>{openCount}</Text>
        </View>
      </View>

      <View style={styles.filterRow}> 
        {FILTER_OPTIONS.map((option) => {
          const isActive = filter === option.value;

          return (
            <Pressable
              key={option.value}
              onPress={() => setFilter(option.value)}
              style={({ hovered, pressed }: any) => [
                styles.filterChip,
                {
                  borderColor: isActive ? theme.colors.primary : theme.colors.border,
                  backgroundColor: isActive ? theme.colors.successLight : theme.colors.surfaceElevated,
                },
                hovered && !isActive && { borderColor: theme.colors.borderFocused },
                pressed && { opacity: 0.82 },
              ]}
            >
              <Text
                style={[
                  styles.filterChipText,
                  {
                    color: isActive ? theme.colors.primary : theme.colors.textSecondary,
                  },
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.addTaskRow}> 
        <TextInput
          value={draftTitle}
          onChangeText={setDraftTitle}
          onSubmitEditing={handleAddTask}
          placeholder="Add task"
          placeholderTextColor={theme.colors.inputPlaceholder}
          style={[
            styles.addTaskInput,
            {
              color: theme.colors.text,
              backgroundColor: theme.colors.inputBackground,
              borderColor: theme.colors.inputBorder,
            },
          ]}
        />

        <Pressable
          disabled={isAddDisabled}
          onPress={handleAddTask}
          style={({ hovered, pressed }: any) => [
            styles.addTaskButton,
            {
              backgroundColor: isAddDisabled ? theme.colors.surfaceElevated : theme.colors.primary,
            },
            hovered && !isAddDisabled && { opacity: 0.92 },
            pressed && { opacity: 0.82 },
          ]}
        >
          <Ionicons
            name="add"
            size={18}
            color={isAddDisabled ? theme.colors.textTertiary : theme.colors.textInverse}
          />
        </Pressable>
      </View>

      <View style={styles.dueDateRow}> 
        <Pressable
          onPress={handleOpenDatePicker}
          style={({ hovered, pressed }: any) => [
            styles.dueDateButton,
            {
              borderColor: isDueDateValid ? theme.colors.inputBorder : theme.colors.danger,
              backgroundColor: theme.colors.inputBackground,
            },
            hovered && { borderColor: theme.colors.borderFocused },
            pressed && { opacity: 0.82 },
          ]}
        >
          <Ionicons
            name="calendar-outline"
            size={14}
            color={isDueDateValid ? theme.colors.textSecondary : theme.colors.danger}
          />
          <Text
            style={[
              styles.dueDateButtonText,
              {
                color: isDueDateValid ? theme.colors.text : theme.colors.danger,
              },
            ]}
            numberOfLines={1}
          >
            {dueDateButtonLabel}
          </Text>
          <Ionicons name="chevron-down" size={14} color={theme.colors.textSecondary} />
        </Pressable>

        <Pressable
          onPress={() => setDraftDueDateFromOffset(0)}
          style={({ hovered, pressed }: any) => [
            styles.dueDateShortcut,
            {
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surfaceElevated,
            },
            hovered && { borderColor: theme.colors.borderFocused },
            pressed && { opacity: 0.82 },
          ]}
        >
          <Text style={[styles.dueDateShortcutText, { color: theme.colors.textSecondary }]}>Today</Text>
        </Pressable>

        <Pressable
          onPress={() => setDraftDueDateFromOffset(1)}
          style={({ hovered, pressed }: any) => [
            styles.dueDateShortcut,
            {
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surfaceElevated,
            },
            hovered && { borderColor: theme.colors.borderFocused },
            pressed && { opacity: 0.82 },
          ]}
        >
          <Text style={[styles.dueDateShortcutText, { color: theme.colors.textSecondary }]}>Tomorrow</Text>
        </Pressable>
      </View>

      <Modal
        transparent
        animationType="fade"
        visible={isDatePickerVisible}
        onRequestClose={() => setIsDatePickerVisible(false)}
      >
        <Pressable style={styles.datePickerOverlay} onPress={() => setIsDatePickerVisible(false)}>
          <Pressable
            onPress={(event: any) => event.stopPropagation()}
            style={[
              styles.datePickerCard,
              {
                backgroundColor: theme.colors.surface,
              },
            ]}
          >
            <View style={styles.datePickerHeader}> 
              <Text style={[styles.datePickerTitle, { color: theme.colors.text }]}>Select due date</Text>
              <Pressable
                onPress={() => setIsDatePickerVisible(false)}
                style={({ pressed }: any) => [styles.datePickerCloseButton, pressed && { opacity: 0.82 }]}
              >
                <Ionicons name="close" size={16} color={theme.colors.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.datePickerMonthRow}> 
              <Pressable
                onPress={handlePickerPreviousMonth}
                style={({ hovered, pressed }: any) => [
                  styles.datePickerMonthButton,
                  hovered && { backgroundColor: theme.colors.cardHover },
                  pressed && { opacity: 0.82 },
                ]}
              >
                <Ionicons name="chevron-back" size={16} color={theme.colors.textSecondary} />
              </Pressable>
              <Text style={[styles.datePickerMonthLabel, { color: theme.colors.text }]}>{formatMonthLabel(pickerMonthDate)}</Text>
              <Pressable
                onPress={handlePickerNextMonth}
                style={({ hovered, pressed }: any) => [
                  styles.datePickerMonthButton,
                  hovered && { backgroundColor: theme.colors.cardHover },
                  pressed && { opacity: 0.82 },
                ]}
              >
                <Ionicons name="chevron-forward" size={16} color={theme.colors.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.datePickerWeekdayRow}> 
              {WEEKDAY_LABELS.map((label, index) => (
                <Text key={`${label}-${index}`} style={[styles.datePickerWeekdayLabel, { color: theme.colors.textTertiary }]}> 
                  {label}
                </Text>
              ))}
            </View>

            <View style={styles.datePickerGrid}> 
              {pickerDates.map((date) => {
                const isSelected = selectedDraftDueDate ? isSameDay(date, selectedDraftDueDate) : false;
                const isCurrentMonth = isSameMonth(date, pickerMonthDate);
                const isToday = isSameDay(date, new Date());

                return (
                  <Pressable
                    key={toDateKey(date)}
                    onPress={() => handleSelectDateFromPicker(date)}
                    style={({ hovered, pressed }: any) => [
                      styles.datePickerDay,
                      { borderColor: 'transparent' },
                      isSelected && {
                        backgroundColor: theme.colors.primary,
                        borderColor: theme.colors.primaryDark,
                      },
                      !isSelected && isToday && { borderColor: theme.colors.primary },
                      hovered && !isSelected && { backgroundColor: theme.colors.cardHover },
                      pressed && { opacity: 0.82 },
                    ]}
                  >
                    <Text
                      style={[
                        styles.datePickerDayLabel,
                        {
                          color: isSelected
                            ? theme.colors.textInverse
                            : isCurrentMonth
                            ? theme.colors.text
                            : theme.colors.textTertiary,
                        },
                      ]}
                    >
                      {date.getDate()}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {completedCount > 0 ? (
        <Pressable
          onPress={handleClearCompleted}
          style={({ hovered, pressed }: any) => [
            styles.clearCompletedButton,
            {
              borderColor: theme.colors.divider,
            },
            hovered && { borderColor: theme.colors.borderFocused },
            pressed && { opacity: 0.84 },
          ]}
        >
          <Text style={[styles.clearCompletedText, { color: theme.colors.textSecondary }]}> 
            Clear completed ({completedCount})
          </Text>
        </Pressable>
      ) : null}

      {isLoading ? (
        <LoadingSkeleton variant="compact-list" count={4} style={styles.loadingWrap} />
      ) : (
        <ScrollView
          style={styles.tasksScroll}
          contentContainerStyle={[
            styles.tasksContent,
            visibleTasks.length === 0 ? styles.tasksContentEmpty : null,
          ]}
          showsVerticalScrollIndicator={false}
        >
          {visibleTasks.length === 0 ? (
            <View style={styles.emptyState}> 
              <Ionicons name="list-outline" size={18} color={theme.colors.textTertiary} />
              <Text style={[styles.emptyStateText, { color: theme.colors.textSecondary }]}> 
                {filter === 'done'
                  ? 'No completed tasks yet.'
                  : filter === 'open'
                  ? 'No open tasks right now.'
                  : 'Add a task to get started.'}
              </Text>
            </View>
          ) : (
            visibleTasks.map((entry) => {
              return (
                <Pressable
                  key={entry.id}
                  onPress={() => handleToggleTask(entry.id)}
                  style={({ hovered, pressed }: any) => [
                    styles.taskRow,
                    {
                      borderColor: theme.colors.divider,
                      backgroundColor: theme.colors.surfaceElevated,
                    },
                    hovered && { borderColor: theme.colors.borderFocused },
                    pressed && { opacity: 0.86 },
                  ]}
                >
                  <Ionicons
                    name={entry.done ? 'checkmark-circle' : 'ellipse-outline'}
                    size={18}
                    color={entry.done ? theme.colors.success : theme.colors.textTertiary}
                  />

                  <View style={styles.taskCopy}> 
                    <Text
                      numberOfLines={2}
                      style={[
                        styles.taskTitle,
                        {
                          color: entry.done ? theme.colors.textTertiary : theme.colors.text,
                          textDecorationLine: entry.done ? 'line-through' : 'none',
                        },
                      ]}
                    >
                      {entry.title}
                    </Text>
                    <Text style={[styles.taskMeta, { color: theme.colors.textTertiary }]}>
                      Due {formatDateKeyLabel(entry.dueDateKey)}
                    </Text>
                    <Text style={[styles.taskMeta, { color: theme.colors.textTertiary }]}>Added {formatCreatedDate(entry.createdAt)}</Text>
                  </View>

                  <Pressable
                    onPress={(event: any) => {
                      event?.stopPropagation?.();
                      handleDeleteTask(entry.id);
                    }}
                    style={({ pressed }: any) => [styles.deleteTaskButton, pressed && { opacity: 0.82 }]}
                  >
                    <Ionicons name="close" size={14} color={theme.colors.textSecondary} />
                  </Pressable>
                </Pressable>
              );
            })
          )}
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  panel: {
    width: 320,
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    minHeight: 0,
  },
  panelHeader: {
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  panelTitle: {
    fontSize: 18,
    fontWeight: '600',
  },
  panelSubtitle: {
    marginTop: 2,
    fontSize: 12,
  },
  countBadge: {
    minWidth: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  countBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  filterRow: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  filterChip: {
    minHeight: 30,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  addTaskRow: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  addTaskInput: {
    flex: 1,
    minHeight: 40,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    fontSize: 13,
    ...Platform.select({
      web: {
        outlineStyle: 'none' as any,
      },
    }),
  },
  addTaskButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  dueDateRow: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  dueDateButton: {
    flex: 1,
    minHeight: 36,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  dueDateButtonText: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
  },
  dueDateShortcut: {
    minHeight: 36,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  dueDateShortcutText: {
    fontSize: 11,
    fontWeight: '600',
  },
  datePickerOverlay: {
    flex: 1,
    backgroundColor: MODAL_BACKDROP_COLOR,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
  },
  datePickerCard: {
    width: 296,
    borderRadius: 18,
    padding: spacing.md,
    ...MODAL_SURFACE_SHADOW,
  },
  datePickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  datePickerTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  datePickerCloseButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  datePickerMonthRow: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  datePickerMonthButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  datePickerMonthLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  datePickerWeekdayRow: {
    marginTop: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 3,
  },
  datePickerWeekdayLabel: {
    width: 36,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '600',
  },
  datePickerGrid: {
    marginTop: spacing.xs,
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  datePickerDay: {
    width: 38,
    height: 38,
    margin: 1,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  datePickerDayLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  clearCompletedButton: {
    marginTop: spacing.sm,
    minHeight: 30,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  clearCompletedText: {
    fontSize: 12,
    fontWeight: '600',
  },
  loadingWrap: {
    marginTop: spacing.md,
    minHeight: 92,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  loadingText: {
    fontSize: 12,
  },
  tasksScroll: {
    flex: 1,
    minHeight: 0,
    marginTop: spacing.sm,
  },
  tasksContent: {
    gap: spacing.sm,
    paddingBottom: spacing.xs,
  },
  tasksContentEmpty: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: 74,
  },
  emptyStateText: {
    fontSize: 12,
    textAlign: 'center',
  },
  taskRow: {
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  taskCopy: {
    flex: 1,
    minWidth: 0,
  },
  taskTitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  taskMeta: {
    marginTop: 2,
    fontSize: 11,
  },
  deleteTaskButton: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
});

export default WebRightRailTasks;
