/* ============================================================
   TALENT FLOW  |  student-notifications-store.js  (Supabase)
   ------------------------------------------------------------
   The student-side mirror of notifications-store.js. That file
   carries "a student did something" to the instructor; this one
   carries "your instructor did something" to the student:

     - a Google Meet the instructor scheduled   (meeting_scheduled)
     - being added to a course by the instructor (enrolled_by_instructor)

   It is deliberately READ-ONLY. Rows in student_notifications are
   created on the server — the schedule_meeting() and
   enroll_students_by_instructor() functions in
   notification-triggers-and-rpcs.sql decide who is notified — so
   there is nothing here a browser could call to forge or spam an
   alert. A student can only read their own rows and mark them read
   (enforced by row-level security, not by trusting this file).

   Reuses the Supabase client auth.js already created via
   window.TalentFlowAuth.supabase, resolved lazily on every call so
   script load order doesn't matter.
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

    // Exact count (not "how many of the latest 30 are unread"), so the
    // badge is right even if someone has a big backlog.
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

    // Opens a WebSocket channel (Supabase Realtime) that fires onInsert the
    // instant a notification row for this student lands. onStatus receives
    // the connection state ('SUBSCRIBED', 'CHANNEL_ERROR', 'TIMED_OUT',
    // 'CLOSED') so student-notifications-ui.js can fall back to polling
    // whenever the socket isn't healthy.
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
