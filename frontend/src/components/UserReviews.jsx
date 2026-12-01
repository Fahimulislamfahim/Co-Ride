import { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import API from '../services/api';

function UserReviews({ userId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    API.get(`/reviews/user/${userId}`)
      .then((res) => { if (active) setData(res.data); })
      .catch((err) => { if (active) setError(err.response?.data?.message || 'Could not load reviews'); });
    return () => { active = false; };
  }, [userId]);

  if (error) return <p className="ride_status_message error_text" role="alert">{error}</p>;
  if (!data) return <p className="ride_status_message">Loading reviews...</p>;

  return (
    <div className="driver_details_card">
      <h3 className="driver_details_title">
        <Star size={16} />
        <span>
          {data.count > 0
            ? `${data.averageRating.toFixed(1)} average · ${data.count} review${data.count === 1 ? '' : 's'}`
            : 'No reviews yet'}
        </span>
      </h3>
      {data.count > 0 && (
        <ul className="review_list">
          {data.reviews.map((review) => (
            <li key={review._id}>
              <strong>{review.reviewer?.name || 'Former user'}</strong> · {review.rating}/5
              <p>{review.comment}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default UserReviews;
