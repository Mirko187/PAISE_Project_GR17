export const rooms = [
  { id: "kitchen", label: "Küche", icon: "◒" },
  { id: "bathroom", label: "Bad", icon: "≈" },
  { id: "living", label: "Wohnzimmer", icon: "⌂" },
  { id: "other", label: "Flur & Sonstiges", icon: "◇" },
] as const;

export type RoomId = typeof rooms[number]["id"];
export const defaultRoom: RoomId = "other";

export function findRoom(id: unknown) {
  return rooms.find(room => room.id === id);
}
