import type { Primitive } from "@shapeshift/shared/scene/schema";
import { Cube, Cylinder, Hexagon, Sphere, Square, Star, TextT } from "@phosphor-icons/react";
import { ConeIcon, HalfSphereIcon, ParaboloidIcon, PyramidIcon, RoofIcon, TorusIcon, TubeIcon, WedgeIcon } from "./icons";

// One icon per shape, for the toolbar, the shape picker and the object list.
export type Icon = React.ComponentType<{ size?: number }>;

export const SHAPE_ICONS: Record<Primitive, Icon> = {
    box: Cube,
    sphere: Sphere,
    cylinder: Cylinder,
    cone: ConeIcon,
    torus: TorusIcon,
    plane: Square,
    wedge: WedgeIcon,
    roof: RoofIcon,
    pyramid: PyramidIcon,
    halfSphere: HalfSphereIcon,
    tube: TubeIcon,
    polygon: Hexagon,
    star: Star,
    text: TextT,
    paraboloid: ParaboloidIcon,
};
