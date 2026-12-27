const SOCIAL_COMMENT_MAX_LENGTH = 1000;
const SOCIAL_PAGE_SIZE_MAX = 50;

function requireId(value, fieldName) {
  if (typeof value !== "string" || !value.trim()) {
    throw new TypeError(`${fieldName} is required.`);
  }
  return value;
}

function throwIfError(result) {
  if (result?.error) throw result.error;
  return result;
}

function isUniqueViolation(error) {
  return error?.code === "23505";
}

export async function getTeacherSocialSummary(supabase, followerId, teacherId) {
  requireId(followerId, "followerId");
  requireId(teacherId, "teacherId");
  const [followers, following] = await Promise.all([
    supabase.rpc("approved_teacher_follower_count", {
      target_teacher_id: teacherId
    }),
    supabase.from("teacher_follows")
      .select("teacher_id")
      .eq("follower_id", followerId)
      .eq("teacher_id", teacherId)
      .maybeSingle()
  ]);
  throwIfError(followers);
  throwIfError(following);
  const followersCount = Number(followers.data ?? 0);
  return {
    followersCount: Number.isSafeInteger(followersCount) && followersCount >= 0 ? followersCount : 0,
    isFollowing: Boolean(following.data)
  };
}

export async function setTeacherFollow(supabase, followerId, teacherId, shouldFollow) {
  requireId(followerId, "followerId");
  requireId(teacherId, "teacherId");
  if (followerId === teacherId) throw new Error("You cannot follow your own profile.");

  if (shouldFollow) {
    const result = await supabase.from("teacher_follows")
      .insert({ follower_id: followerId, teacher_id: teacherId });
    if (result?.error && !isUniqueViolation(result.error)) throw result.error;
    return true;
  }

  const result = await supabase.from("teacher_follows")
    .delete()
    .eq("follower_id", followerId)
    .eq("teacher_id", teacherId);
  throwIfError(result);
  return false;
}

export async function getLectureSocialSummary(supabase, userId, lectureId) {
  requireId(userId, "userId");
  requireId(lectureId, "lectureId");
  const [likes, comments, liked] = await Promise.all([
    supabase.from("lecture_likes")
      .select("user_id", { count: "exact", head: true })
      .eq("lecture_id", lectureId),
    supabase.from("lecture_comments")
      .select("id", { count: "exact", head: true })
      .eq("lecture_id", lectureId),
    supabase.from("lecture_likes")
      .select("lecture_id")
      .eq("user_id", userId)
      .eq("lecture_id", lectureId)
      .maybeSingle()
  ]);
  throwIfError(likes);
  throwIfError(comments);
  throwIfError(liked);
  return {
    likesCount: Number.isInteger(likes.count) ? likes.count : 0,
    commentsCount: Number.isInteger(comments.count) ? comments.count : 0,
    isLiked: Boolean(liked.data)
  };
}

export async function setLectureLike(supabase, userId, lectureId, shouldLike) {
  requireId(userId, "userId");
  requireId(lectureId, "lectureId");
  if (shouldLike) {
    const result = await supabase.from("lecture_likes")
      .insert({ user_id: userId, lecture_id: lectureId });
    if (result?.error && !isUniqueViolation(result.error)) throw result.error;
    return true;
  }

  const result = await supabase.from("lecture_likes")
    .delete()
    .eq("user_id", userId)
    .eq("lecture_id", lectureId);
  throwIfError(result);
  return false;
}

export async function listLectureComments(supabase, lectureId, page = 0, pageSize = 20) {
  requireId(lectureId, "lectureId");
  if (!Number.isInteger(page) || page < 0) throw new RangeError("page must be a non-negative integer.");
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > SOCIAL_PAGE_SIZE_MAX) {
    throw new RangeError(`pageSize must be between 1 and ${SOCIAL_PAGE_SIZE_MAX}.`);
  }
  const from = page * pageSize;
  const result = await supabase.from("lecture_comments")
    .select("id,user_id,body,created_at")
    .eq("lecture_id", lectureId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, from + pageSize - 1);
  throwIfError(result);
  return Array.isArray(result.data) ? result.data : [];
}

export async function addLectureComment(supabase, userId, lectureId, body) {
  requireId(userId, "userId");
  requireId(lectureId, "lectureId");
  if (typeof body !== "string") throw new TypeError("Comment must be text.");
  const normalizedBody = body.trim();
  if (!normalizedBody || normalizedBody.length > SOCIAL_COMMENT_MAX_LENGTH) {
    throw new RangeError(`Comment must contain 1 to ${SOCIAL_COMMENT_MAX_LENGTH} characters.`);
  }
  const result = await supabase.from("lecture_comments")
    .insert({ user_id: userId, lecture_id: lectureId, body: normalizedBody })
    .select("id,user_id,body,created_at")
    .single();
  throwIfError(result);
  return result.data;
}

export async function deleteLectureComment(supabase, userId, commentId) {
  requireId(userId, "userId");
  requireId(commentId, "commentId");
  const result = await supabase.from("lecture_comments")
    .delete()
    .eq("id", commentId)
    .eq("user_id", userId)
    .select("id")
    .maybeSingle();
  throwIfError(result);
  if (!result.data?.id) {
    throw new Error("Comment not found or you do not have permission to delete it.");
  }
  return true;
}


export async function listUserNotifications(supabase, userId, limit = 25) {
  requireId(userId, "userId");
  if (!Number.isInteger(limit) || limit < 1 || limit > SOCIAL_PAGE_SIZE_MAX) {
    throw new RangeError(`limit must be between 1 and ${SOCIAL_PAGE_SIZE_MAX}.`);
  }
  const result = await supabase.from("user_notifications")
    .select("id,actor_id,event_type,lecture_id,comment_id,created_at,read_at")
    .eq("recipient_id", userId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  throwIfError(result);
  return Array.isArray(result.data) ? result.data : [];
}

export async function markUserNotificationRead(supabase, userId, notificationId) {
  requireId(userId, "userId");
  requireId(notificationId, "notificationId");
  const result = await supabase.from("user_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", notificationId)
    .eq("recipient_id", userId)
    .is("read_at", null)
    .select("id")
    .maybeSingle();
  throwIfError(result);
  if (!result.data?.id) {
    throw new Error("Notification not found or you do not have permission to update it.");
  }
  return true;
}
