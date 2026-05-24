import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme, borderRadius, spacing } from '../../theme';
import LoadingSkeleton from '../LoadingSkeleton';
import { useAuth } from '../../context/AuthContext';
import {
  getRightRailTasks,
  type RightRailTask,
  setRightRailTasks,
  toDateKey,
} from '../../services/WebRightRailTasksStore';

const WEEKDAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;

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

const buildMonthGrid = (monthDate: Date): Date[] => {
  const firstDay = startOfMonth(monthDate);
  const firstDayOffset = firstDay.getDay();
  const gridStartDate = new Date(firstDay.getFullYear(), firstDay.getMonth(), 1 - firstDayOffset);

  return Array.from({ length: 42 }, (_, index) => {
    return new Date(gridStartDate.getFullYear(), gridStartDate.getMonth(), gridStartDate.getDate() + index);
  });
};

const formatMonthLabel = (date: Date): string => {
  return date.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
};

const formatSelectedDateLabel = (date: Date): string => {
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
};

const formatCreatedTime = (createdAt: string): string => {
  const parsed = new Date(createdAt);
  if (Number.isNaN(parsed.getTime())) {
    return 'Added recently';
  }

  return `Added ${parsed.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })}`;
};

export const WebRightRailCalendar: React.FC = () => {
  const { theme } = useTheme();
  const { user } = useAuth();

  const [monthDate, setMonthDate] = useState(() => startOfMonth(new Date()));
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [draftTaskTitle, setDraftTaskTitle] = useState('');
  const [tasks, setTasks] = useState<RightRailTask[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [hasHydrated, setHasHydrated] = useState(false);

  const selectedDateKey = useMemo(() => toDateKey(selectedDate), [selectedDate]);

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

  const openTaskCountsByDate = useMemo(() => {
    const nextMap = new Map<string, number>();

    tasks.forEach((task) => {
      if (task.done) {
        return;
      }

      nextMap.set(task.dueDateKey, (nextMap.get(task.dueDateKey) || 0) + 1);
    });

    return nextMap;
  }, [tasks]);

  const selectedDateTasks = useMemo(() => {
    return tasks
      .filter((entry) => entry.dueDateKey === selectedDateKey)
      .sort((left, right) => {
        if (left.done !== right.done) {
          return left.done ? 1 : -1;
        }

        return new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime();
      });
  }, [selectedDateKey, tasks]);

  const selectedDateOpenCount = useMemo(
    () => selectedDateTasks.filter((entry) => !entry.done).length,
    [selectedDateTasks]
  );

  const monthGridDates = useMemo(() => {
    return buildMonthGrid(monthDate);
  }, [monthDate]);

  const isAddButtonDisabled = draftTaskTitle.trim().length === 0;

  const handlePreviousMonth = useCallback(() => {
    setMonthDate((previous) => new Date(previous.getFullYear(), previous.getMonth() - 1, 1));
  }, []);

  const handleNextMonth = useCallback(() => {
    setMonthDate((previous) => new Date(previous.getFullYear(), previous.getMonth() + 1, 1));
  }, []);

  const handleSelectDate = useCallback((date: Date) => {
    setSelectedDate(date);
    setMonthDate(startOfMonth(date));
  }, []);

  const handleJumpToToday = useCallback(() => {
    const today = new Date();
    setSelectedDate(today);
    setMonthDate(startOfMonth(today));
  }, []);

  const handleAddTask = useCallback(() => {
    const normalizedTitle = draftTaskTitle.trim();
    if (!normalizedTitle) {
      return;
    }

    const createdAt = new Date().toISOString();

    setTasks((previous) => [
      ...previous,
      {
        id: `${createdAt}-${Math.random().toString(16).slice(2, 8)}`,
        title: normalizedTitle,
        done: false,
        createdAt,
        dueDateKey: selectedDateKey,
      },
    ]);
    setDraftTaskTitle('');
  }, [draftTaskTitle, selectedDateKey]);

  const handleToggleTask = useCallback((id: string) => {
    setTasks((previous) => {
      return previous.map((entry) => {
        if (entry.id !== id) {
          return entry;
        }

        return {
          ...entry,
          done: !entry.done,
        };
      });
    });
  }, []);

  const handleDeleteTask = useCallback((id: string) => {
    setTasks((previous) => previous.filter((entry) => entry.id !== id));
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
          <Text style={[styles.panelTitle, { color: theme.colors.text }]}>Calendar</Text>
          <Text style={[styles.panelSubtitle, { color: theme.colors.textSecondary }]}>Tasks by due date</Text>
        </View>

        <Pressable
          onPress={handleJumpToToday}
          style={({ hovered, pressed }: any) => [
            styles.todayButton,
            {
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surfaceElevated,
            },
            hovered && { borderColor: theme.colors.primary },
            pressed && { opacity: 0.84 },
          ]}
        >
          <Text style={[styles.todayButtonText, { color: theme.colors.primary }]}>Today</Text>
        </Pressable>
      </View>

      <View style={styles.monthHeader}> 
        <Pressable
          onPress={handlePreviousMonth}
          style={({ hovered, pressed }: any) => [
            styles.monthArrow,
            hovered && { backgroundColor: theme.colors.cardHover },
            pressed && { opacity: 0.82 },
          ]}
        >
          <Ionicons name="chevron-back" size={16} color={theme.colors.textSecondary} />
        </Pressable>
        <Text style={[styles.monthLabel, { color: theme.colors.text }]}>{formatMonthLabel(monthDate)}</Text>
        <Pressable
          onPress={handleNextMonth}
          style={({ hovered, pressed }: any) => [
            styles.monthArrow,
            hovered && { backgroundColor: theme.colors.cardHover },
            pressed && { opacity: 0.82 },
          ]}
        >
          <Ionicons name="chevron-forward" size={16} color={theme.colors.textSecondary} />
        </Pressable>
      </View>

      <View style={styles.weekdayRow}> 
        {WEEKDAY_LABELS.map((label, index) => (
          <Text key={`${label}-${index}`} style={[styles.weekdayLabel, { color: theme.colors.textTertiary }]}> 
            {label}
          </Text>
        ))}
      </View>

      <View style={styles.calendarGrid}> 
        {monthGridDates.map((date) => {
          const dateKey = toDateKey(date);
          const isSelected = isSameDay(date, selectedDate);
          const isToday = isSameDay(date, new Date());
          const isCurrentMonth = isSameMonth(date, monthDate);
          const taskCount = openTaskCountsByDate.get(dateKey) || 0;

          return (
            <Pressable
              key={`${dateKey}-${isCurrentMonth ? 'current' : 'adjacent'}`}
              onPress={() => handleSelectDate(date)}
              style={({ hovered, pressed }: any) => [
                styles.dayCell,
                {
                  borderColor: 'transparent',
                },
                isSelected && {
                  backgroundColor: theme.colors.primary,
                  borderColor: theme.colors.primaryDark,
                },
                !isSelected && isToday && { borderColor: theme.colors.primary },
                hovered && !isSelected && { backgroundColor: theme.colors.cardHover },
                pressed && { opacity: 0.8 },
              ]}
            >
              <Text
                style={[
                  styles.dayCellLabel,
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

              {taskCount > 0 ? (
                <View
                  style={[
                    styles.dayCountPill,
                    {
                      backgroundColor: isSelected ? 'rgba(255,255,255,0.22)' : theme.colors.successLight,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.dayCountLabel,
                      {
                        color: isSelected ? theme.colors.textInverse : theme.colors.primary,
                      },
                    ]}
                  >
                    {taskCount > 9 ? '9+' : taskCount}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.agendaHeader, { borderTopColor: theme.colors.divider }]}> 
        <View>
          <Text style={[styles.agendaDateLabel, { color: theme.colors.text }]}>{formatSelectedDateLabel(selectedDate)}</Text>
          <Text style={[styles.agendaCountLabel, { color: theme.colors.textSecondary }]}> 
            {selectedDateOpenCount} open of {selectedDateTasks.length} {selectedDateTasks.length === 1 ? 'task' : 'tasks'}
          </Text>
        </View>
      </View>

      <View style={styles.addTaskRow}> 
        <TextInput
          value={draftTaskTitle}
          onChangeText={setDraftTaskTitle}
          onSubmitEditing={handleAddTask}
          placeholder="Add task for this date"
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
          disabled={isAddButtonDisabled}
          onPress={handleAddTask}
          style={({ hovered, pressed }: any) => [
            styles.addTaskButton,
            {
              backgroundColor: isAddButtonDisabled ? theme.colors.surfaceElevated : theme.colors.primary,
            },
            hovered && !isAddButtonDisabled && { opacity: 0.92 },
            pressed && { opacity: 0.82 },
          ]}
        >
          <Ionicons
            name="add"
            size={18}
            color={isAddButtonDisabled ? theme.colors.textTertiary : theme.colors.textInverse}
          />
        </Pressable>
      </View>

      {isLoading ? (
        <LoadingSkeleton variant="compact-list" count={4} style={styles.loadingWrap} />
      ) : (
        <ScrollView
          style={styles.tasksScroll}
          contentContainerStyle={[
            styles.tasksContent,
            selectedDateTasks.length === 0 ? styles.tasksContentEmpty : null,
          ]}
          showsVerticalScrollIndicator={false}
        >
          {selectedDateTasks.length === 0 ? (
            <View style={styles.emptyState}> 
              <Ionicons name="checkmark-done-circle-outline" size={18} color={theme.colors.textTertiary} />
              <Text style={[styles.emptyStateText, { color: theme.colors.textSecondary }]}>No tasks due on this date.</Text>
            </View>
          ) : (
            selectedDateTasks.map((entry) => {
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
                    hovered && {
                      borderColor: theme.colors.borderFocused,
                    },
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
                        styles.taskText,
                        {
                          color: entry.done ? theme.colors.textTertiary : theme.colors.text,
                          textDecorationLine: entry.done ? 'line-through' : 'none',
                        },
                      ]}
                    >
                      {entry.title}
                    </Text>
                    <Text style={[styles.taskMeta, { color: theme.colors.textTertiary }]}>{formatCreatedTime(entry.createdAt)}</Text>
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
  todayButton: {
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
  todayButtonText: {
    fontSize: 12,
    fontWeight: '700',
  },
  monthHeader: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  monthArrow: {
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
  monthLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  weekdayRow: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 3,
  },
  weekdayLabel: {
    width: 38,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '600',
  },
  calendarGrid: {
    marginTop: spacing.xs,
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 2,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  dayCellLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  dayCountPill: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    minWidth: 14,
    height: 14,
    borderRadius: 7,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCountLabel: {
    fontSize: 9,
    fontWeight: '700',
    lineHeight: 11,
  },
  agendaHeader: {
    marginTop: spacing.sm,
    borderTopWidth: 1,
    paddingTop: spacing.sm,
  },
  agendaDateLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  agendaCountLabel: {
    marginTop: 2,
    fontSize: 12,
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
  taskText: {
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

export default WebRightRailCalendar;
