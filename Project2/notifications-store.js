/* ============================================================
   TALENT FLOW  |  student-notifications-store.js  (Supabase)
   ------------------------------------------------------------
   Carries instructor actions to the student:
     - Zoom / Google Meet scheduled        (meeting_scheduled)
     - New assignment published            (assignment_created)
     - Added to a course by an instructor  (enrolled_by_instructor)

   Read-only for the client: rows are created server-side by
   database triggers & RPCs in notification-triggers-and-rpcs.sql.
   ============================================================ */
(function () {
    'use strict';

    function getSupabase() {
        return window.TalentFlowAuth && window.TalentFlowAuth.supabase;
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
        const { data, error } = await supabase
            .from('student_notifications')
            .select('*')
            .eq('student_id', studentId)
            .order('created_at', { ascending: false })
            .limit(limit);
        if (error) { console.error('Loading notifications failed:', error); return []; }
        return (data || []).map(mapRow);
    }

    async function getMyUnreadCount(studentId) {
        const supabase = getSupabase();
        if (!supabase || !studentId) return 0;
        const { count, error } = await supabase
            .from('student_notifications')
            .select('id', { count: 'exact', head: true })
            .eq('student_id', studentId)
            .eq('read', false);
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

    function subscribe(studentId, onInsert, onStatus) {
        const supabase = getSupabase();
        if (!supabase || !studentId || typeof onInsert !== 'function') return () => {};

        const channel = supabase
            .channel(`student-notifications-${studentId}`)
            .on('postgres_changes', {
                event: 'INSERT',
                schema: 'public',
                table: 'student_notifications',
                filter: `student_id=eq.${studentId}`,
            }, (payload) => onInsert(mapRow(payload.new)))
            .subscribe((status) => {
                if (typeof onStatus === 'function') onStatus(status);
            });

        return () => supabase.removeChannel(channel);
    }

    window.TalentFlowStudentNotifications = {
        getMyNotifications,
        getMyUnreadCount,
        markAllRead,
        subscribe,
    };
})();
