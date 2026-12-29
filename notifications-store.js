/* ============================================================
   TALENT FLOW  |  notifications-store.js  (Supabase)
   ------------------------------------------------------------
   Backend for the instructor "Student Activity" notification
   bell and the red unread dots on the Courses / Assignments /
   Students sidebar icons.

   Enrollment and assignment-submission notifications are created
   SERVER-SIDE (notification-triggers-and-rpcs.sql) so they can
   never be lost or duplicated.
   ============================================================ */
(function () {
    'use strict';

    function getSupabase() {
        return window.TalentFlowAuth && window.TalentFlowAuth.supabase;
    }

    function mapRow(r) {
        return {
            id: r.id,
            instructorId: r.instructor_id,
            studentId: r.student_id,
            studentName: r.student_name || 'A student',
            studentAvatar: r.student_avatar || '',
            type: r.type,
            categories: r.categories || [],
            courseId: r.course_id,
            courseTitle: r.course_title || '',
            assignmentId: r.assignment_id,
            assignmentTitle: r.assignment_title || '',
            message: r.message,
            read: r.read,
            createdAt: r.created_at,
        };
    }

    function resolveStudentIdentity() {
        let bridge = {};
        try {
            const raw = localStorage.getItem('tf_student_profile');
            bridge = raw ? JSON.parse(raw) : {};
        } catch (err) {
            bridge = {};
        }
        const user = window.TalentFlowUser || {};
        const email = user.email || '';
        return {
            id: user.uid || null,
            name: bridge.fullName || user.displayName || (email ? email.split('@')[0] : 'A student'),
            avatar: bridge.avatar || user.photoURL || '',
        };
    }

    async function createNotification(patch) {
        const supabase = getSupabase();
        if (!supabase || !patch || !patch.instructorId || !patch.message) return null;

        const row = {
            instructor_id: patch.instructorId,
            student_id: patch.studentId || null,
            student_name: patch.studentName || null,
            student_avatar: patch.studentAvatar || null,
            type: patch.type,
            categories: patch.categories || [],
            course_id: patch.courseId || null,
            course_title: patch.courseTitle || null,
            assignment_id: patch.assignmentId || null,
            assignment_title: patch.assignmentTitle || null,
            message: patch.message,
        };

        try {
            const { data, error } = await supabase
                .from('notifications')
                .insert(row)
                .select('*')
                .maybeSingle();
            if (error) throw error;
            return data ? mapRow(data) : null;
        } catch (err) {
            console.error('Could not create notification:', err);
            return null;
        }
    }

    // Created server-side by trg_notify_instructor_on_enrollment
    function notifyEnrollment() {
        return Promise.resolve(null);
    }

    function notifyMaterialAccess({ instructorId, studentId, studentName, studentAvatar, courseId, courseTitle }) {
        return createNotification({
            instructorId, studentId, studentName, studentAvatar, courseId, courseTitle,
            type: 'material_view',
            categories: ['course'],
            message: `${studentName || 'A student'} opened the materials for ${courseTitle || 'your course'}`,
        });
    }

    // Created server-side by submit_assignment() RPC
    function notifySubmission() {
        return Promise.resolve(null);
    }

    async function getRecent(instructorId, limit = 30) {
        const supabase = getSupabase();
        if (!supabase || !instructorId) return [];
        const { data, error } = await supabase
            .from('notifications')
            .select('*')
            .eq('instructor_id', instructorId)
            .order('created_at', { ascending: false })
            .limit(limit);
        if (error) { console.error('Loading notifications failed:', error); return []; }
        return (data || []).map(mapRow);
    }

    async function getForCourse(instructorId, courseId, limit = 20) {
        const supabase = getSupabase();
        if (!supabase || !instructorId || !courseId) return [];
        const { data, error } = await supabase
            .from('notifications')
            .select('*')
            .eq('instructor_id', instructorId)
            .eq('course_id', courseId)
            .order('created_at', { ascending: false })
            .limit(limit);
        if (error) { console.error('Loading course activity failed:', error); return []; }
        return (data || []).map(mapRow);
    }

    async function getUnreadSummary(instructorId) {
        const empty = { total: 0, course: 0, assignment: 0, student: 0 };
        const supabase = getSupabase();
        if (!supabase || !instructorId) return empty;

        const { data, error } = await supabase
            .from('notifications')
            .select('categories')
            .eq('instructor_id', instructorId)
            .eq('read', false);
        if (error) { console.error('Loading unread notification summary failed:', error); return empty; }

        const summary = { ...empty };
        (data || []).forEach((row) => {
            summary.total++;
            (row.categories || []).forEach((c) => {
                if (summary[c] !== undefined) summary[c]++;
            });
        });
        return summary;
    }

    async function markAllRead(instructorId) {
        const supabase = getSupabase();
        if (!supabase || !instructorId) return;
        const { error } = await supabase
            .from('notifications')
            .update({ read: true })
            .eq('instructor_id', instructorId)
            .eq('read', false);
        if (error) console.error('Marking all notifications read failed:', error);
    }

    async function markCategoryRead(instructorId, category) {
        const supabase = getSupabase();
        if (!supabase || !instructorId || !category) return;
        const { error } = await supabase
            .from('notifications')
            .update({ read: true })
            .eq('instructor_id', instructorId)
            .eq('read', false)
            .contains('categories', [category]);
        if (error) console.error(`Marking "${category}" notifications read failed:`, error);
    }

    function subscribeToInstructor(instructorId, onInsert, onStatus) {
        const supabase = getSupabase();
        if (!supabase || !instructorId || typeof onInsert !== 'function') return () => {};

        const channel = supabase
            .channel(`notifications-${instructorId}`)
            .on('postgres_changes', {
                event: 'INSERT',
                schema: 'public',
                table: 'notifications',
                filter: `instructor_id=eq.${instructorId}`,
            }, (payload) => onInsert(mapRow(payload.new)))
            .subscribe((status) => {
                if (typeof onStatus === 'function') onStatus(status);
            });

        return () => supabase.removeChannel(channel);
    }

    window.TalentFlowNotifications = {
        resolveStudentIdentity,
        notifyEnrollment,
        notifyMaterialAccess,
        notifySubmission,
        getRecent,
        getForCourse,
        getUnreadSummary,
        markAllRead,
        markCategoryRead,
        subscribeToInstructor,
    };
})();
