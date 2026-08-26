import React from "react";

interface WebpageStreamPlayerProps {
  title: string;
  url: string;
}

export function WebpageStreamPlayer({ title, url }: WebpageStreamPlayerProps) {
  return (
    <iframe
      allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
      allowFullScreen
      referrerPolicy="no-referrer"
      sandbox="allow-forms allow-same-origin allow-scripts allow-presentation"
      src={url}
      title={`${title} 即時影像播放頁`}
    />
  );
}
