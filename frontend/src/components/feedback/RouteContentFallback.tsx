import React from 'react';
import { Card, Skeleton, Space } from '@arco-design/web-react';

// The skeleton must not use `.page-container`: React keeps the previous
// Suspense fallback in the DOM as `display: none !important` while a route
// resolves, so a fallback that shares the page class makes "one page is
// mounted" assertions match two elements.
const RouteContentFallback: React.FC = () => (
  <div className="route-content-fallback" data-testid="route-content-fallback">
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      <Card className="page-panel">
        <Skeleton
          animation
          text={{
            rows: 2,
            width: ['28%', '48%'],
          }}
        />
      </Card>
      <Card className="page-panel">
        <Skeleton
          animation
          text={{
            rows: 8,
            width: ['100%', '100%', '92%', '100%', '88%', '100%', '96%', '72%'],
          }}
        />
      </Card>
    </Space>
  </div>
);

export default RouteContentFallback;
