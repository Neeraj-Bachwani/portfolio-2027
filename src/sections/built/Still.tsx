import { getImageProps } from "next/image";
type StillImage = { src: string; width: number; height: number };

/** One photograph of a room: composed for wide screens and, separately, for tall ones. */
export function Still({ room, alt, eager }: { room: { wide: StillImage; tall: StillImage }; alt: string; eager?: boolean }) {
  const common = { alt, sizes: "100vw", quality: 75, loading: eager ? ("eager" as const) : ("lazy" as const) };
  const tall = getImageProps({ ...common, ...room.tall }).props;
  const { props } = getImageProps({ ...common, ...room.wide });
  return (
    <picture>
      <source media="(orientation: portrait)" srcSet={tall.srcSet} sizes="100vw" width={room.tall.width} height={room.tall.height} />
      {/* eslint-disable-next-line jsx-a11y/alt-text -- alt is in props */}
      <img {...props} className="size-full object-cover" />
    </picture>
  );
}
