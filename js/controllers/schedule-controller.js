/**
 * Manages the lifecycle of user schedules, including creating, switching, duplicating,
 * and deleting schedule instances.
 */

import { State } from '../state.js';
import { Storage } from '../storage.js';
import { UIModals } from '../ui/ui-modals.js';
import { UIRenderer } from '../ui/ui-renderer.js';

export const ScheduleController = {
    updateScheduleName(newName) {
        const sched = State.activeSchedule;
        if (sched) {
            sched.name = newName;
            sched.lastModified = Date.now();
            Storage.save();
            UIRenderer.updateScheduleDisplay();
        }
    },

    snapshotSchedule() {
        const currentSched = State.activeSchedule;
        if (!currentSched) return;

        const newId = 'sched-' + Date.now();
        State.schedules.push({
            id: newId,
            name: currentSched.name + ' Copy',
            lastModified: Date.now(),
            terms: structuredClone(currentSched.terms || {})
        });
        State.activeScheduleId = newId;
        State.pinnedScheduleId = null;
        State.hoveredScheduleId = null;

        Storage.save();
        UIRenderer.renderSidebarSchedules();
        UIRenderer.renderTable();

        if (UIRenderer.elements.activeScheduleName) {
            UIRenderer.elements.activeScheduleName.focus();
            UIRenderer.elements.activeScheduleName.select();
        }
    },

    hoverSchedule(id) {
        if (State.pinnedScheduleId) return;
        State.hoveredScheduleId = id;
        UIRenderer.renderTable();
    },

    unhoverSchedule() {
        if (State.pinnedScheduleId) return;
        State.hoveredScheduleId = null;
        UIRenderer.renderTable();
    },

    togglePinSchedule(id) {
        State.pinnedScheduleId = (State.pinnedScheduleId === id) ? null : id;
        State.hoveredScheduleId = null;
        UIRenderer.updateSidebarHighlights();
        UIRenderer.renderTable();
    },

    switchSchedule(scheduleId) {
        const targetSched = State.getSchedule(scheduleId);
        if (!targetSched) return;

        if (State.schedules.some(s => s.id === scheduleId)) {
            State.activeScheduleId = scheduleId;
        } else {
            const newId = 'sched-' + Date.now();
            State.schedules.push({
                id: newId,
                name: targetSched.name,
                lastModified: Date.now(),
                terms: structuredClone(targetSched.terms || {})
            });
            State.activeScheduleId = newId;
        }

        State.pinnedScheduleId = null;
        State.hoveredScheduleId = null;
        Storage.save();
        UIRenderer.renderSidebarSchedules();
        UIRenderer.renderGeneratedSchedules();
        UIRenderer.renderTable();
    },

    deleteActiveSchedule(bypass = false) {
        this.deleteSchedule(State.activeScheduleId, bypass);
    },

    deleteSchedule(scheduleId, bypass = false) {
        const genIdx = State.generatedSchedules.findIndex(s => s.id === scheduleId);
        if (genIdx !== -1) {
            State.generatedSchedules.splice(genIdx, 1);
            if (State.pinnedScheduleId === scheduleId) State.pinnedScheduleId = null;
            if (State.hoveredScheduleId === scheduleId) State.hoveredScheduleId = null;
            UIRenderer.renderGeneratedSchedules();
            UIRenderer.updateScheduleDisplay();
            UIRenderer.renderTable();
            return;
        }

        const execute = () => {
            if (State.schedules.length <= 1) return;

            State.schedules = State.schedules.filter(s => s.id !== scheduleId);
            if (State.activeScheduleId === scheduleId) {
                const remaining = [...State.schedules].sort((a, b) => (b.lastModified || 0) - (a.lastModified || 0));
                State.activeScheduleId = remaining[0].id;
            }
            if (State.pinnedScheduleId === scheduleId) State.pinnedScheduleId = null;
            if (State.hoveredScheduleId === scheduleId) State.hoveredScheduleId = null;

            Storage.save();
            UIRenderer.renderSidebarSchedules();
            UIRenderer.renderTable();
        };

        if (bypass) execute();
        else UIModals.showConfirm("Delete Schedule", "Are you sure you want to permanently delete this schedule?", execute);
    }
};