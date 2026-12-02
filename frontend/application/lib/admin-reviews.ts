import api from "@/lib/api"; // your axios/fetch client

export async function adminSetReviewSpoiler(
  reviewId: string,
  isSpoiler: boolean = true,
) {
  const res = await api.patch(`/admin/reviews/${reviewId}/spoiler`, {
    isSpoiler,
  });
  return res.data;
}

export async function adminDeleteReview(reviewId: string) {
  const res = await api.delete(`/admin/reviews/${reviewId}`);
  return res.data;
}
