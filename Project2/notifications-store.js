/* ============================================================
   TALENT FLOW  |  student-notifications-store.js  (Supabase)
   ============================================================ */
(function () {
    'use strict';

    const NOTIF_PREFS_KEY = 'tf_student_notif_prefs';

    function getSupabase() {
        return window.TalentFlowAuth && window.TalentFlowAuth.supabase;
    }

    function getNotificationPrefs() {
        const defaults = {
            email: true,
            assignments: true,
            meetings: true,
            courses: true,
            platform: false,
        };

        let fromAuth = {};
        try {
            const s = window.TalentFlowAuth && window.TalentFlowAuth.getSettings && window.TalentFlowAuth.getSettings();
            if (s && s.notifications) fromAuth = s.notifications;
        } catch (err) {}

        let fromBridge = {};
        try {
            const raw = localStorage.getItem(NOTIF_PREFS_KEY);
            if (raw) fromBridge = JSON.parse(raw) || {};
        } catch (err) {}

        return { ...defaults, ...fromAuth, ...fromBridge };
    }

    function getEnabledTypes(prefs = getNotificationPrefs()) {
        const types = [];
        if (prefs.meetings) types.push('meeting_scheduled');
        if (prefs.assignments) types.push('assignment_created');
        if (prefs.courses) types.push('enrolled_by_instructor', 'course_announcement');
        if (prefs.platform) types.push('platform_update');
        return types;
    }

    function mapRow(r) {
        return {
            id: r.id,
            studentId: r.student_id,
            instructorId: r.instructor_id,
            instructorName: r.instructor_name || 'Your instructor',
            instructorAvatar: r.instructor_avatar || '',
            type: r.type,
            courseId: r.course_id,
            courseTitle: r.course_title || '',
            meetingId: r.meeting_id,
            meetLink: r.meet_link || '',
            meetingTitle: r.meeting_title || '',
            meetingAgenda: r.meeting_agenda || '',
            scheduledAt: r.scheduled_at,
            durationMinutes: r.duration_minutes,
            assignmentId: r.assignment_id || null,
            assignmentTitle: r.assignment_title || '',
            dueDate: r.due_date || null,
            message: r.message,
            read: r.read,
            createdAt: r.created_at,
        };
    }

    async function getMyNotifications(studentId, limit = 30) {
        const supabase = getSupabase();
        if (!supabase || !studentId) return [];

        const enabledTypes = getEnabledTypes();
        if (!enabledTypes.length) return [];

        const { data, error } = await supabase
            .from('student_notifications')
            .select('*')
            .eq('student_id', studentId)
            .in('type', enabledTypes)
            .order('created_at', { ascending: false })
            .limit(limit);
        if (error) { console.error('Loading notifications failed:', error); return []; }
        return (data || []).map(mapRow);
    }

    async function getMyUnreadCount(studentId) {
        const supabase = getSupabase();
        if (!supabase || !studentId) return 0;

        const enabledTypes = getEnabledTypes();
        if (!enabledTypes.length) return 0;

        const { count, error } = await supabase
            .from('student_notifications')
            .select('id', { count: 'exact', head: true })
            .eq('student_id', studentId)
            .eq('read', false)
            .in('type', enabledTypes);
        if (error) { console.error('Loading unread count failed:', error); return 0; }
        return count || 0;
    }

    async function markAllRead(studentId) {
        const supabase = getSupabase();
        if (!supabase || !studentId) return;
        const { error } = await supabase
            .from('student_notifications')
            .update({ read: true })
            .eq('student_id', studentId)
            .eq('read', false);
        if (error) console.error('Marking notifications read failed:', error);
    }

    async function markOneRead(studentId, notificationId) {
        const supabase = getSupabase();
        if (!supabase || !studentId || !notificationId) return;
        const { error } = await supabase
            .from('student_notifications')
            .update({ read: true })
            .eq('student_id', studentId)
            .eq('id', notificationId)
            .eq('read', false);
        if (error) console.error('Marking notification read failed:', error);
    }

    function subscribe(studentId, onChange, onStatus) {
        const supabase = getSupabase();
        if (!supabase || !studentId || typeof onChange !== 'function') return () => {};

        const channel = supabase
            .channel(`student-notifications-${studentId}`)
            .on('postgres_changes', {
                event: '*',
                schema: 'public',
                table: 'student_notifications',
                filter: `student_id=eq.${studentId}`,
            }, (payload) => {
                if (payload.eventType === 'DELETE') {
                    onChange(null, payload.eventType);
                    return;
                }
                const mapped = mapRow(payload.new);
                const enabledTypes = getEnabledTypes();
                if (enabledTypes.includes(mapped.type)) {
                    onChange(mapped, payload.eventType);
                }
            })
            .subscribe((status) => {
                if (typeof onStatus === 'function') onStatus(status);
            });

        return () => supabase.removeChannel(channel);
    }

    window.TalentFlowStudentNotifications = {
        getNotificationPrefs,
        getEnabledTypes,
        getMyNotifications,
        getMyUnreadCount,
        markAllRead,
        markOneRead,
        subscribe,
    };
})();
