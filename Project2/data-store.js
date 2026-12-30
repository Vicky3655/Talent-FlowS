/* ============================================================
   TALENT FLOW  |  data-store.js  (Supabase)
   ============================================================ */

function getSupabase() {
  const client = window.TalentFlowAuth && window.TalentFlowAuth.supabase;
  if (!client) {
    throw new Error('Supabase client is not ready yet.');
  }
  return client;
}

/* ── COURSES ─────────────────────────────────────────────── */

function mapCourseRow(c) {
  return {
    id: c.id,
    instructorId: c.instructor_id,
    title: c.title,
    desc: c.description,
    thumb: c.thumb,
    alt: c.alt,
    lessons: c.lessons,
    status: c.status,
    notify: c.notify,
    materials: c.materials || [],
  };
}

async function getCourses(instructorId) {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('courses')
    .select('*')
    .eq('instructor_id', instructorId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map(mapCourseRow);
}

async function saveCourse(instructorId, courseData, courseId = null) {
  const supabase = getSupabase();
  const payload = {
    title: courseData.title,
    description: courseData.desc,
    thumb: courseData.thumb,
    alt: courseData.alt,
    lessons: courseData.lessons,
    status: courseData.status,
    notify: courseData.notify,
    materials: courseData.materials || [],
  };

  if (courseId) {
    const { error } = await supabase.from('courses').update(payload).eq('id', courseId);
    if (error) throw error;
    return courseId;
  }

  const { data, error } = await supabase
    .from('courses')
    .insert({ ...payload, instructor_id: instructorId })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

async function deleteCourse(courseId, materials = []) {
  const supabase = getSupabase();
  const paths = (materials || []).map((m) => m?.path).filter(Boolean);
  if (paths.length) {
    const { error: storageErr } = await supabase.storage
      .from('course-materials')
      .remove(paths);
    if (storageErr) console.error('Could not clean up material files:', storageErr);
  }

  const { error } = await supabase.from('courses').delete().eq('id', courseId);
  if (error) throw error;
}

async function updateCourseMaterials(courseId, materials) {
  const supabase = getSupabase();
  const { error } = await supabase.from('courses').update({ materials }).eq('id', courseId);
  if (error) throw error;
}

async function uploadCourseMaterial(instructorId, courseKey, file) {
  const supabase = getSupabase();
  if (!file) throw new Error('No file selected.');
  const safeName = (file.name || 'material')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_');
  const folder = courseKey || 'general';
  const path = `${instructorId}/${folder}/${Date.now()}_${safeName}`;
  const contentType = file.type || 'application/octet-stream';

  const { error: uploadError } = await supabase.storage
    .from('course-materials')
    .upload(path, file, { contentType, upsert: true });
  if (uploadError) throw uploadError;

  const { data } = supabase.storage.from('course-materials').getPublicUrl(path);
  return {
    url: data.publicUrl,
    path,
    mimeType: contentType,
  };
}

async function removeCourseMaterialFile(path) {
  if (!path) return;
  const supabase = getSupabase();
  const { error } = await supabase.storage.from('course-materials').remove([path]);
  if (error) console.error('Could not remove material file from storage:', error);
}

async function uploadCourseThumbnail(instructorId, fileOrDataUrl) {
  const supabase = getSupabase();
  let fileBody = fileOrDataUrl;
  let contentType = 'image/jpeg';
  let ext = 'jpg';

  if (typeof fileOrDataUrl === 'string') {
    const res = await fetch(fileOrDataUrl);
    fileBody = await res.blob();
    contentType = fileBody.type || contentType;
  } else {
    contentType = fileOrDataUrl.type || contentType;
    const nameExt = (fileOrDataUrl.name || '').split('.').pop();
    if (nameExt) ext = nameExt;
  }

  const path = `${instructorId}/${Date.now()}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from('course-thumbnails')
    .upload(path, fileBody, { contentType, upsert: true });
  if (uploadError) throw uploadError;

  const { data } = supabase.storage.from('course-thumbnails').getPublicUrl(path);
  return data.publicUrl;
}

/* ── STUDENT-FACING CATALOG & PUBLIC PROFILES ──────────────── */

async function getPublishedCourses() {
  const supabase = getSupabase();
  const { data: courses, error } = await supabase
    .from('courses')
    .select('*')
    .eq('status', 'published')
    .order('created_at', { ascending: false });
  if (error) throw error;

  const instructorIds = [...new Set((courses || []).map(c => c.instructor_id).filter(Boolean))];
  const profilesById = {};

  if (instructorIds.length) {
    const { data: profiles, error: pErr } = await supabase
      .from('public_profiles')
      .select('id, full_name, avatar')
      .in('id', instructorIds);
    if (pErr) console.error('Could not load instructor profiles for course catalog:', pErr);
    (profiles || []).forEach((p) => { profilesById[p.id] = p; });
  }

  return (courses || []).map((c) => {
    const p = profilesById[c.instructor_id] || {};
    return {
      ...mapCourseRow(c),
      instructorName: p.full_name || 'Talent Flow Instructor',
      instructorAvatar: p.avatar || '',
    };
  });
}

function mapPublicProfile(p) {
  if (!p) return null;
  return {
    id: p.id || null,
    fullName: p.full_name || p.fullName || p.name || '',
    avatar: p.avatar || p.avatar_url || p.photo_url || '',
    title: p.title || p.headline || p.job_title || p.role_title || '',
    bio: p.bio || p.about || p.description || '',
    expertise: p.expertise || p.skills || p.subjects || p.specialty || p.specialties || '',
    education: p.education || p.qualifications || p.degree || p.background || '',
    experience: p.experience ?? p.years_experience ?? p.years_of_experience ?? '',
    website: p.website || p.portfolio || p.url || '',
    linkedin: p.linkedin || p.linkedin_url || '',
    github: p.github || p.github_url || '',
    location: p.location || p.city || p.country || '',
    email: p.public_email || p.email || '',
  };
}

async function getPublicProfile(instructorId) {
  if (!instructorId) return null;
  const supabase = getSupabase();

  try {
    const { data, error } = await supabase.rpc('get_public_instructor_profile', {
      p_instructor_id: instructorId,
    });
    if (!error && data) {
      return mapPublicProfile(data);
    }
  } catch (err) {
    console.warn('get_public_instructor_profile RPC fallback:', err);
  }

  const { data, error } = await supabase
    .from('public_profiles')
    .select('*')
    .eq('id', instructorId)
    .maybeSingle();
  if (error) throw error;
  return mapPublicProfile(data);
}

/* ── MEETINGS (GOOGLE MEET / ZOOM) ───────────────────────── */

async function scheduleMeeting({
  courseId = null,
  studentId = null,
  meetLink = '',
  scheduledAt,
  durationMinutes = 30,
  title = null,
  agenda = '',
}) {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('schedule_meeting', {
    p_course_id: courseId || null,
    p_student_id: studentId || null,
    p_meet_link: meetLink || '',
    p_scheduled_at: scheduledAt,
    p_duration_minutes: durationMinutes,
    p_title: title,
    p_agenda: agenda || '',
  });
  if (error) throw error;
  return data;
}

async function getScheduledMeetingsForInstructor(instructorId) {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('meetings')
    .select('*')
    .eq('instructor_id', instructorId)
    .order('scheduled_at', { ascending: true });
  if (error) throw error;
  return (data || []).map((m) => ({
    id: m.id,
    courseId: m.course_id,
    studentId: m.student_id,
    instructorId: m.instructor_id,
    title: m.title,
    agenda: m.agenda || '',
    meetLink: m.meet_link || '',
    scheduledAt: m.scheduled_at,
    durationMinutes: m.duration_minutes,
    createdAt: m.created_at,
  }));
}

async function attachMeetingLink(meetingId, meetLink) {
  const supabase = getSupabase();
  const { error } = await supabase.rpc('attach_meeting_link', {
    p_meeting_id: meetingId,
    p_meet_link: meetLink,
  });
  if (error) throw error;
}

async function deleteMeeting(meetingId) {
  const supabase = getSupabase();
  const { error: nErr } = await supabase
    .from('student_notifications')
    .delete()
    .eq('meeting_id', meetingId);
  if (nErr) console.error('Could not remove meeting notifications:', nErr);

  const { error } = await supabase.from('meetings').delete().eq('id', meetingId);
  if (error) throw error;
}

/* ── INSTRUCTOR ASSIGNMENTS ──────────────────────────────────── */

function normalizeSubmission(s) {
  if (!s || typeof s !== 'object') return s;
  const hasScore =
    s.score !== null &&
    s.score !== undefined &&
    s.score !== '' &&
    !Number.isNaN(Number(s.score));
  return {
    ...s,
    score: hasScore ? Number(s.score) : null,
    submissionText: s.submissionText ?? s.text ?? '',
    submissionLink: s.submissionLink ?? s.link ?? '',
  };
}

function mapAssignmentRow(a) {
  return {
    id: a.id,
    instructorId: a.instructor_id,
    title: a.title,
    course: a.course,
    instructions: a.instructions,
    dueDate: a.due_date,
    maxScore: a.max_score,
    assignTo: a.assign_to,
    status: a.status,
    submissions: (a.submissions || []).map(normalizeSubmission),
  };
}

async function getAssignments(instructorId) {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('assignments')
    .select('*')
    .eq('instructor_id', instructorId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map(mapAssignmentRow);
}

async function saveAssignment(instructorId, assignmentData, assignmentId = null) {
  const supabase = getSupabase();
  const payload = {
    title: assignmentData.title,
    course: assignmentData.course,
    instructions: assignmentData.instructions,
    due_date: assignmentData.dueDate,
    max_score: assignmentData.maxScore,
    assign_to: assignmentData.assignTo,
    status: assignmentData.status,
  };
  if (assignmentData.submissions !== undefined) payload.submissions = assignmentData.submissions;

  if (assignmentId) {
    const { error } = await supabase.from('assignments').update(payload).eq('id', assignmentId);
    if (error) throw error;
    return assignmentId;
  }

  const { data, error } = await supabase
    .from('assignments')
    .insert({ ...payload, instructor_id: instructorId })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

async function deleteAssignmentDoc(assignmentId) {
  const supabase = getSupabase();
  const { error } = await supabase.from('assignments').delete().eq('id', assignmentId);
  if (error) throw error;
}

async function updateSubmissions(assignmentId, submissions) {
  const supabase = getSupabase();
  const { error } = await supabase.from('assignments').update({ submissions }).eq('id', assignmentId);
  if (error) throw error;
}

/* ── STUDENTS, AGGREGATED FROM ENROLLMENTS ─────────────────── */

async function getStudentsForInstructor(instructorId) {
  const supabase = getSupabase();
  const { data: courses, error: cErr } = await supabase
    .from('courses')
    .select('id, title')
    .eq('instructor_id', instructorId);
  if (cErr) throw cErr;

  const courseIds = (courses || []).map((c) => c.id);
  const courseTitleById = {};
  (courses || []).forEach((c) => { courseTitleById[c.id] = c.title; });
  if (!courseIds.length) return [];

  const { data: enrollments, error: eErr } = await supabase
    .from('enrollments')
    .select('student_id, course_id, progress, enrolled_at')
    .in('course_id', courseIds);
  if (eErr) throw eErr;

  const byStudent = {};
  (enrollments || []).forEach((e) => {
    if (!byStudent[e.student_id]) {
      byStudent[e.student_id] = { courseIds: [], progressSum: 0, progressCount: 0, enrolledAt: e.enrolled_at };
    }
    const rec = byStudent[e.student_id];
    rec.courseIds.push(e.course_id);
    if (typeof e.progress === 'number') { rec.progressSum += e.progress; rec.progressCount += 1; }
    if (e.enrolled_at && (!rec.enrolledAt || e.enrolled_at < rec.enrolledAt)) rec.enrolledAt = e.enrolled_at;
  });

  const studentIds = Object.keys(byStudent);
  if (!studentIds.length) return [];

  const { data: profiles, error: pErr } = await supabase
    .from('public_profiles')
    .select('id, full_name, avatar')
    .in('id', studentIds);
  if (pErr) console.error('Could not load student profiles:', pErr);
  const profileById = {};
  (profiles || []).forEach((p) => { profileById[p.id] = p; });

  const assignments = await getAssignments(instructorId);
  const gradeStats = {};
  assignments.forEach((a) => {
    const max = a.maxScore || 100;
    (a.submissions || []).forEach((s) => {
      if (s.score === null || s.score === undefined) return;
      if (!gradeStats[s.studentId]) gradeStats[s.studentId] = { sum: 0, count: 0 };
      gradeStats[s.studentId].sum += (s.score / max) * 100;
      gradeStats[s.studentId].count += 1;
    });
  });

  return studentIds.map((id) => {
    const rec = byStudent[id];
    const p = profileById[id] || {};
    const g = gradeStats[id];
    return {
      id,
      name: p.full_name || 'Talent Flow Student',
      avatar: p.avatar || '',
      courseIds: rec.courseIds,
      courseTitles: rec.courseIds.map((cid) => courseTitleById[cid]).filter(Boolean),
      grade: g && g.count ? Math.round(g.sum / g.count) : null,
      enrolledAt: rec.enrolledAt || null,
      status: 'active',
      lastActive: null,
    };
  });
}

/* ── STUDENT-FACING ASSIGNMENTS & FILE UPLOAD ───────────────── */

async function uploadAssignmentFile(assignmentId, studentId, file) {
  const supabase = getSupabase();
  if (!file) throw new Error('No file selected.');
  const safeName = (file.name || 'submission')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_');
  const path = `${studentId}/${assignmentId}/${Date.now()}_${safeName}`;
  const contentType = file.type || 'application/octet-stream';

  const { error: uploadError } = await supabase.storage
    .from('assignment-submissions')
    .upload(path, file, { contentType, upsert: true });
  if (uploadError) throw uploadError;

  const { data } = supabase.storage
    .from('assignment-submissions')
    .getPublicUrl(path);
  return data.publicUrl;
}

async function getAssignmentsForStudent(studentId) {
  const supabase = getSupabase();
  const { data: enrollments, error: eErr } = await supabase
    .from('enrollments')
    .select('course_title')
    .eq('student_id', studentId);
  if (eErr) throw eErr;

  const courseTitles = [...new Set((enrollments || []).map((e) => e.course_title).filter(Boolean))];
  if (!courseTitles.length) return [];

  const { data: assignments, error: aErr } = await supabase
    .from('assignments')
    .select('*')
    .in('course', courseTitles)
    .neq('status', 'draft')
    .order('due_date', { ascending: true });
  if (aErr) throw aErr;

  return (assignments || []).map((a) => {
    const mapped = mapAssignmentRow(a);
    const submission = mapped.submissions.find((s) => s.studentId === studentId) || null;
    return { ...mapped, submission };
  });
}

async function submitStudentAssignment(assignmentId, studentId, submission) {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('submit_assignment', {
    p_assignment_id: assignmentId,
    p_text: submission.text || '',
    p_link: submission.link || '',
  });
  if (error) throw error;
  return data;
}

/* ── PUBLIC INTERFACE ─────────────────────────────────────── */
window.TalentFlowData = {
  getCourses,
  saveCourse,
  deleteCourse,
  updateCourseMaterials,
  uploadCourseMaterial,
  removeCourseMaterialFile,
  uploadCourseThumbnail,
  uploadAssignmentFile,
  getPublishedCourses,
  getPublicProfile,
  scheduleMeeting,
  getScheduledMeetingsForInstructor,
  attachMeetingLink,
  deleteMeeting,
  getAssignments,
  saveAssignment,
  deleteAssignmentDoc,
  updateSubmissions,
  getStudentsForInstructor,
  getAssignmentsForStudent,
  submitStudentAssignment,
};
