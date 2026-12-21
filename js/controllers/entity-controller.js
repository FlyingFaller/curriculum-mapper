/**
 * Handles CRUD operations for core curriculum entities
 * (Courses, Terms, Tags, and the Global Whitelist).
 */

import { State } from '../state.js';
import { Storage } from '../storage.js';
import { UIModals } from '../ui/ui-modals.js';
import { UIRenderer } from '../ui/ui-renderer.js';
import { Utils } from '../utils.js';
import { GridController } from './grid-controller.js';

export const EntityController = {
    saveWhitelist() {
        const rawInput = UIModals.getWhitelistData();
        State.whitelist = Utils.parseList(rawInput);
        Storage.save();
        UIModals.closeAll();
        UIRenderer.renderTable();
    },

    saveCourse() {
        const formData = UIModals.getCourseFormData();
        const id = Utils.sanitizeId(formData.id);
        if (!id) return alert("Course ID is required.");

        if (formData.originalId && formData.originalId !== id) {
            if (State.getCourse(id)) return alert("A course with this new ID already exists!");
            State.updateCourseId(formData.originalId, id);
            if (State.selectedCourseId === formData.originalId) State.selectedCourseId = id;
            if (State.pinnedNode?.cId === formData.originalId) State.pinnedNode.cId = id;
        }

        const fields = {
            title: formData.title,
            credits: formData.credits,
            prereqs: Utils.parseList(formData.prereqs),
            coreqs: Utils.parseList(formData.coreqs),
            joint: Utils.parseList(formData.joint),
            tagIds: formData.tags,
            desc: formData.desc,
            color: formData.color
        };

        const existing = State.getCourse(id);
        if (existing) {
            Object.assign(existing, fields);
        } else {
            State.courses.push({ id, ...fields, offerings: {} });
        }

        Storage.save();
        UIModals.closeAll();
        UIRenderer.renderTable();
    },

    deleteCourse(courseId, bypass = false) {
        const execute = () => {
            if (State.pinnedNode?.cId === courseId) GridController.clearPin();
            if (State.selectedCourseId === courseId) State.selectedCourseId = null;
            State.deleteCourse(courseId);
            Storage.save();
            UIRenderer.renderTable();
        };
        if (bypass) execute();
        else UIModals.showConfirm("Delete Course", `Delete course ${courseId} completely?`, execute);
    },

    saveMeetings() {
        const { cId, tId, blocks } = UIModals.getMeetingFormData();
        if (!cId || !tId) return;

        for (let i = 0; i < blocks.length; i++) {
            const b = blocks[i];
            if (b.days.length === 0) return alert(`Block ${i + 1}: Select at least one day (or remove the block).`);
            if (b.start === null || b.end === null || b.start >= b.end) {
                return alert(`Block ${i + 1}: End time must be after start time.`);
            }
        }

        State.setOfferingMeetings(cId, tId, blocks);
        Storage.save();
        UIModals.closeAll();
        UIRenderer.refreshCell(cId, tId);
        if (State.pinnedNode) UIRenderer.handleMouseOver(State.pinnedNode.cId, State.pinnedNode.tId, true);
    },

    saveTerm() {
        const formData = UIModals.getTermFormData();
        if (!formData.name) return;

        if (formData.id) {
            const term = State.getTerm(formData.id);
            if (term) {
                term.name = formData.name;
                term.color = formData.color;
            }
        } else {
            const newId = 't-' + Date.now();
            State.terms.push({ id: newId, name: formData.name, color: formData.color });
        }

        Storage.save();
        UIModals.closeAll();
        UIRenderer.renderTable();
    },

    deleteTerm(termId, bypass = false) {
        const execute = () => {
            if (State.pinnedNode?.tId === termId) GridController.clearPin();
            State.terms = State.terms.filter(t => t.id !== termId);

            State.courses.forEach(course => {
                if (course.offerings) delete course.offerings[termId];
            });
            [...State.schedules, ...State.generatedSchedules].forEach(sched => {
                if (sched.terms) delete sched.terms[termId];
            });

            Storage.save();
            UIRenderer.renderTable();
        };
        if (bypass) execute();
        else UIModals.showConfirm("Delete Term", "Delete this term and all course offerings in it?", execute);
    },

    saveTag() {
        const formData = UIModals.getTagFormData();
        if (!formData.name) return alert("Tag name is required");

        let constraints = null;
        if (formData.enableConstraints) {
            const maxVal = formData.max;
            constraints = {
                type: formData.reqType,
                metric: formData.metric,
                min: parseInt(formData.min) || 0,
                max: maxVal ? parseInt(maxVal) : null,
                weight: parseInt(formData.weight) || 5
            };
        }

        let newTagId = null;
        if (formData.idInput) {
            const tag = State.getTag(formData.idInput);
            if (tag) {
                tag.name = formData.name;
                tag.color = formData.color;
                tag.icon = formData.icon;
                tag.constraints = constraints;
            }
        } else {
            newTagId = 'tag-' + Date.now();
            State.tags.push({ id: newTagId, name: formData.name, color: formData.color, icon: formData.icon, constraints });
        }

        Storage.save();
        UIModals.closeTagEditor();
        UIModals.updateGlobalTagsList();

        const courseData = UIModals.getCourseFormData();
        const checkedBoxes = courseData.tags;
        if (newTagId) checkedBoxes.push(newTagId);
        UIModals.updateCourseTags(checkedBoxes);
        UIRenderer.renderBody();
    },

    deleteTag(tagId, bypass = false) {
        const execute = () => {
            State.tags = State.tags.filter(t => t.id !== tagId);
            State.courses.forEach(c => c.tagIds = (c.tagIds || []).filter(t => t !== tagId));
            Storage.save();
            UIModals.updateGlobalTagsList();
            UIModals.updateCourseTags();
            UIRenderer.renderTable();
        };
        if (bypass) execute();
        else UIModals.showConfirm("Delete Tag", "Are you sure? This will remove the tag from all courses.", execute);
    }
};