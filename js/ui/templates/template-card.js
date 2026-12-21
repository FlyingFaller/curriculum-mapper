/**
 * Pure functions that consume state data and return parameterized HTML strings
 * for individual course cards, dependency tags, and action menus.
 */

import { State } from '../../state.js';
import { Utils } from '../../utils.js';

export const TemplateCard = {
    generateCourseCardHTML(course, term, isHidden, isBankCard = false) {
        const isSingleton = Object.keys(course.offerings || {}).length === 1;
        const singletonStyles = isSingleton ? 'text-accent' : '';
        const hiddenClass = isHidden ? 'hidden-instance' : '';
        const compactClass = State.compactMode ? 'compact-mode-card shrink-0' : '';
        const isPinned = State.pinnedNode && State.pinnedNode.cId === course.id && State.pinnedNode.tId === (term ? term.id : 'bank');
        const selectedClass = (isBankCard && course.id === State.selectedCourseId) || isPinned ? 'selected-card' : '';

        const isTermLocked = (!isBankCard && term) ? State.isTermLocked(term.id) : false;
        const isCourseLocked = (!isBankCard && term) ? State.isCourseLocked(course.id, term.id) : false;
        const lockedClass = (!isHidden && (isTermLocked || isCourseLocked)) ? 'locked-card' : '';
        const lockBadge = (!isTermLocked && isCourseLocked)
            ? `<i class="ph-fill ph-lock text-meta mr-1 align-baseline" title="Locked in this term"></i>`
            : '';

        const meetings = (!isBankCard && term) ? State.getOfferingMeetings(course.id, term.id) : [];
        const timeStr = Utils.formatMeetings(meetings);
        const timeBadge = timeStr
            ? `<div class="card-time-badge" title="${timeStr}"><i class="ph-fill ph-clock text-sm"></i></div>`
            : '';

        const cStyleStr = (isBankCard && course.color) ? `style="background-color: ${course.color}; color: ${Utils.getContrastColor(course.color)};"` : ``;
        const actionHook = isBankCard ? 'select-course' : 'toggle-pin';
        const tidVal = term ? term.id : 'bank';

        return `
            <div ${cStyleStr} class="course-card ${compactClass} ${hiddenClass} ${lockedClass} ${selectedClass} card-node flex flex-col justify-between group/card relative overflow-hidden"
                 data-cid="${course.id}" data-tid="${tidVal}" data-action="${actionHook}">
                 <div class="flex flex-col w-full">
                    <span class="font-bold text-heading leading-tight truncate pr-8 ${singletonStyles}" title="${course.id}">${lockBadge}${course.id} <span class="font-normal text-meta not-italic opacity-80">(${course.credits})</span></span>
                    <div class="text-base truncate leading-tight mt-0.5" title="${course.title}">${course.title}</div>
                 </div>
                 ${course.joint && course.joint.length ? `<div class="text-meta mt-auto font-medium opacity-80 truncate leading-tight pb-0.5 italic ${timeStr ? 'pr-5' : ''}" title="Joint: ${course.joint.join(', ')}">Joint: ${course.joint.join(', ')}</div>` : `<div class="mt-auto"></div>`}
                 ${this._buildCardTagDots(course.tagIds)}
                 ${timeBadge}
                 ${this._buildCardActionMenu(course, term, isBankCard, isHidden, isTermLocked, isCourseLocked)}
            </div>`;
    },

    _buildCardTagDots(tagIds) {
        if (!tagIds || tagIds.length === 0) return '';
        let html = `<div class="card-tag-dots">`;
        tagIds.forEach(tId => {
            const tag = State.getTag(tId);
            if (tag) {
                const iconClass = tag.icon || 'ph-circle';
                html += `<i class="ph-fill ${iconClass} text-sm " style="color: ${tag.color}" title="${tag.name}"></i>`;
            }
        });
        html += `</div>`;
        return html;
    },

    _buildCardActionMenu(course, term, isBankCard, isHidden, isTermLocked, isCourseLocked) {
        if (State.isPreviewMode) return '';
        let buttons = '';

        if (isBankCard) {
            buttons = `
                <button class="btn-icon" data-action="edit-course" data-cid="${course.id}" title="Edit Course"><i class="ph ph-pencil-simple text-base leading-none"></i></button>
                <button class="btn-icon-danger" data-action="delete-course" data-cid="${course.id}" title="Delete Course"><i class="ph ph-trash text-base leading-none"></i></button>`;
        } else if (isTermLocked) {
            if (isHidden) return '';
            buttons = `
                <button class="btn-icon-danger" data-action="hide-dead-ends" data-cid="${course.id}" data-tid="${term.id}" title="Hide Dead Ends for this sequence"><i class="ph ph-magic-wand text-base leading-none"></i></button>`;
        } else if (isCourseLocked) {
            buttons = `
                <button class="btn-icon-danger" data-action="hide-dead-ends" data-cid="${course.id}" data-tid="${term.id}" title="Hide Dead Ends for this sequence"><i class="ph ph-magic-wand text-base leading-none"></i></button>
                <button class="btn-icon" data-action="open-meeting-modal" data-cid="${course.id}" data-tid="${term.id}" title="Set Meeting Times"><i class="ph ph-clock text-base leading-none"></i></button>
                <button class="btn-icon" data-action="toggle-course-lock" data-cid="${course.id}" data-tid="${term.id}" title="Unlock course"><i class="ph-fill ph-lock text-base leading-none"></i></button>`;
        } else {
            const eyeIcon = isHidden ? 'ph-eye-slash' : 'ph-eye';
            buttons = `
                <button class="btn-icon-danger" data-action="hide-dead-ends" data-cid="${course.id}" data-tid="${term.id}" title="Hide Dead Ends for this sequence"><i class="ph ph-magic-wand text-base leading-none"></i></button>
                <button class="btn-icon" data-action="open-meeting-modal" data-cid="${course.id}" data-tid="${term.id}" title="Set Meeting Times"><i class="ph ph-clock text-base leading-none"></i></button>
                <button class="btn-icon" data-action="toggle-course-lock" data-cid="${course.id}" data-tid="${term.id}" title="Lock course in this term"><i class="ph ph-lock-open text-base leading-none"></i></button>
                <button class="btn-icon" data-action="toggle-hidden" data-cid="${course.id}" data-tid="${term.id}" title="Toggle active status"><i class="ph ${eyeIcon} text-base leading-none"></i></button>
                <button class="btn-icon-danger" data-action="remove-card" data-cid="${course.id}" data-tid="${term.id}" title="Remove offering from term"><i class="ph ph-x text-base leading-none"></i></button>`;
        }

        return `<div class="card-action-menu top-0.5 right-0.5">${buttons}</div>`;
    }
};