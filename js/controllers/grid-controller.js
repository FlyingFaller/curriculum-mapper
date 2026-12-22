/**
 * Handles user interactions with the curriculum board, such as adding/removing
 * global offerings, toggling per-schedule visibility/locks, pinning, and error pruning.
 */

import { State }       from '../state.js';
import { Storage }     from '../storage.js';
import { HoverEngine } from '../hover-engine.js';
import { UIModals }    from '../ui/ui-modals.js';
import { UIRenderer }  from '../ui/ui-renderer.js';

export const GridController = {
    toggleCompactMode() {
        State.compactMode = !State.compactMode;
        if (!State.compactMode) State.selectedCourseId = null;
        UIRenderer.toggleCompactModeStyles();
        UIRenderer.renderTable();
    },

    toggleBreakdown() {
        State.showBreakdown = !State.showBreakdown;
        UIRenderer.toggleBreakdownStyles();
        UIRenderer.renderTable();
    },

    toggleTermLock(termId) {
        if (State.isPreviewMode) return;
        if (!State.toggleTermLock(termId)) return;
        Storage.save();
        UIRenderer.renderTable();
    },

    toggleCourseLock(courseId, termId) {
        if (State.isPreviewMode) return;
        if (!State.toggleCourseLock(courseId, termId)) return;
        Storage.save();
        UIRenderer.refreshCell(courseId, termId);
        if (State.pinnedNode) UIRenderer.handleMouseOver(State.pinnedNode.cId, State.pinnedNode.tId, true);
        else UIRenderer.handleMouseOver(courseId, termId);
    },

    showAllHidden(bypass = false) {
        if (State.isPreviewMode) return;
        const execute = () => {
            State.courses.forEach(course => {
                Object.keys(course.offerings || {}).forEach(tId => {
                    if (State.isTermLocked(tId, State.activeSchedule)) return;
                    State.setCellActive(course.id, tId, true);
                });
            });
            Storage.save();
            UIRenderer.renderTable();
        };
        if (bypass) execute();
        else UIModals.showConfirm("Unhide All", "Are you sure you want to make all hidden course cards visible in unlocked terms?", execute);
    },

    hideErrors(bypass = false) {
        if (State.isPreviewMode) return;
        const execute = () => {
            let changed = true;
            const passLimit = 100;
            let passes = 0;

            while (changed && passes < passLimit) {
                changed = false;
                passes++;
                const toHide = [];

                for (const term of State.terms) {
                    if (State.isTermLocked(term.id, State.activeSchedule)) continue;
                    const activeCourses = State.getActiveCoursesInTerm(term.id, State.activeSchedule);
                    for (const cId of activeCourses) {
                        if (State.isCourseLocked(cId, term.id, State.activeSchedule)) continue;
                        const { status } = HoverEngine.analyze(cId, term.id);
                        if (status.hasTempError || status.hasMissError) {
                            toHide.push({ cId, tId: term.id });
                        }
                    }
                }

                if (toHide.length > 0) {
                    toHide.forEach(({ cId, tId }) => State.setCellActive(cId, tId, false));
                    changed = true;
                }
            }
            Storage.save();
            UIRenderer.renderTable();
        };
        if (bypass) execute();
        else UIModals.showConfirm("Hide Errors", "This will automatically hide unlocked scheduled instances that have missing or incorrectly timed prerequisites. Proceed?", execute);
    },

    _applyReset(initFn) {
        localStorage.removeItem('curriculumMap');
        initFn();
        Storage.save();
        UIModals.closeAll();
        UIRenderer.setGeneratorSummary('');
        UIRenderer.renderGeneratedSchedules();
        UIRenderer.renderSidebarSchedules();
        UIRenderer.renderTable();
    },

    resetMap() {
        if (State.isPreviewMode) return;
        UIModals.openResetModal();
    },

    resetToExample() {
        if (State.isPreviewMode) return;
        this._applyReset(() => State.initExample());
    },

    resetToBlank() {
        if (State.isPreviewMode) return;
        this._applyReset(() => State.initDefault());
    },

    togglePin(courseId, termId) {
        if (State.pinnedNode && State.pinnedNode.cId === courseId && State.pinnedNode.tId === termId) {
            this.clearPin();
        } else {
            State.pinnedNode = { cId: courseId, tId: termId };
            UIRenderer.renderBody();
            UIRenderer.handleMouseOver(courseId, termId, true);
        }
    },

    clearPin() {
        State.pinnedNode = null;
        UIRenderer.renderBody();
        UIRenderer.handleMouseOut();
    },

    selectCourse(courseId) {
        if (State.isPreviewMode) return;
        if (State.pinnedNode) this.clearPin();
        State.selectedCourseId = (State.selectedCourseId === courseId) ? null : courseId;
        UIRenderer.renderBody();
    },

    toggleCell(courseId, termId) {
        if (State.isPreviewMode || State.isTermLocked(termId, State.activeSchedule)) return;
        const course = State.getCourse(courseId);
        if (!course || State.hasOffering(courseId, termId)) return;

        (course.offerings ??= {})[termId] = {};
        State.setCellActive(courseId, termId, true);
        Storage.save();
        UIRenderer.refreshCell(courseId, termId);
        if (State.pinnedNode) UIRenderer.handleMouseOver(State.pinnedNode.cId, State.pinnedNode.tId, true);
    },

    removeCard(courseId, termId, bypass = false) {
        if (State.isPreviewMode || !State.hasOffering(courseId, termId)) return;
        if (State.isTermLocked(termId, State.activeSchedule) || State.isCourseLocked(courseId, termId, State.activeSchedule)) return;

        const execute = () => {
            if (State.pinnedNode?.cId === courseId && State.pinnedNode?.tId === termId) {
                this.clearPin();
            }
            State.removeOffering(courseId, termId);
            Storage.save();
            UIRenderer.refreshCell(courseId, termId);
            if (State.pinnedNode) UIRenderer.handleMouseOver(State.pinnedNode.cId, State.pinnedNode.tId, true);
            else UIRenderer.handleMouseOut();
        };

        const termName = State.getTerm(termId)?.name || termId;
        if (bypass) execute();
        else UIModals.showConfirm("Remove Offering", `Remove ${courseId} from ${termName} across all schedules?`, execute);
    },

    toggleHidden(courseId, termId) {
        if (State.isPreviewMode || !State.hasOffering(courseId, termId)) return;
        if (State.isTermLocked(termId, State.activeSchedule) || State.isCourseLocked(courseId, termId, State.activeSchedule)) return;

        const isActive = State.isCourseActive(courseId, termId, State.activeSchedule);
        State.setCellActive(courseId, termId, !isActive);
        Storage.save();
        UIRenderer.refreshCell(courseId, termId);
        if (State.pinnedNode) UIRenderer.handleMouseOver(State.pinnedNode.cId, State.pinnedNode.tId, true);
    },

    hideDeadEnds(courseId, termId) {
        if (State.isPreviewMode) return;
        const { highlights } = HoverEngine.analyze(courseId, termId);
        let hiddenCount = 0;

        for (const [key, semantic] of Object.entries(highlights)) {
            if (semantic === 'errorTemp') {
                const [targetCid, targetTid] = key.split('::');
                if (State.isEffectivelyLocked(targetCid, targetTid, State.activeSchedule)) continue;
                if (State.setCellActive(targetCid, targetTid, false)) {
                    hiddenCount++;
                }
            }
        }
        if (hiddenCount > 0) {
            Storage.save();
            UIRenderer.renderTable();
            UIRenderer.handleMouseOver(courseId, termId, true);
        }
    }
};