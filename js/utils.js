/**
 * Pure helper functions for cross-cutting concerns, including ID sanitization,
 * string parsing, color contrast calculations, and meeting time utilities.
 */

export const Utils = {
    sanitizeId: (str) => str.toUpperCase().replace(/\s+/g, '').replace(/[^A-Z0-9_-]/g, ''),
    parseList: (str) => str.split(',').map(s => s.trim().toUpperCase().replace(/\s+/g, '')).filter(s => s.length > 0),

    getContrastColor(colorStr) {
        if (!colorStr) return '#000000';
        let r, g, b;
        if (colorStr.startsWith('rgb')) {
            const match = colorStr.match(/\d+/g);
            if (!match || match.length < 3) return '#000000';
            r = parseInt(match[0]);
            g = parseInt(match[1]);
            b = parseInt(match[2]);
        } else {
            let hex = colorStr.replace('#', '');
            if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
            r = parseInt(hex.substr(0, 2), 16);
            g = parseInt(hex.substr(2, 2), 16);
            b = parseInt(hex.substr(4, 2), 16);
        }
        const yiq = ((r * 299) + (g * 587) + (b * 114)) / 1000;
        return (yiq >= 128) ? '#000000' : '#ffffff';
    },

    setColoris(el, color) {
        if (el) {
            el.value = color;
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
        }
    },

    // --- Meeting Time Helpers ---
    DAY_LABELS: { 1: 'M', 2: 'T', 3: 'W', 4: 'Th', 5: 'F' },

    minutesToTimeInput(mins) {
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    },

    timeInputToMinutes(str) {
        if (!str || !str.includes(':')) return null;
        const [h, m] = str.split(':').map(Number);
        if (Number.isNaN(h) || Number.isNaN(m)) return null;
        return (h * 60) + m;
    },

    formatMinutes(mins) {
        const h24 = Math.floor(mins / 60);
        const m = String(mins % 60).padStart(2, '0');
        const suffix = h24 >= 12 ? 'PM' : 'AM';
        const h12 = h24 % 12 || 12;
        return `${h12}:${m} ${suffix}`;
    },

    formatMeetings(meetings) {
        if (!Array.isArray(meetings) || meetings.length === 0) return '';
        return meetings.map(block => {
            const daysStr = [...(block.days || [])]
                .sort((a, b) => a - b)
                .map(d => this.DAY_LABELS[d] || '')
                .join('');
            return `${daysStr} ${this.formatMinutes(block.start)}–${this.formatMinutes(block.end)}`;
        }).join(', ');
    },

    meetingsOverlap(meetingsA, meetingsB) {
        if (!meetingsA?.length || !meetingsB?.length) return false;
        for (const a of meetingsA) {
            for (const b of meetingsB) {
                const sharesDay = (a.days || []).some(d => (b.days || []).includes(d));
                if (sharesDay && a.start < b.end && b.start < a.end) {
                    return true;
                }
            }
        }
        return false;
    }
};