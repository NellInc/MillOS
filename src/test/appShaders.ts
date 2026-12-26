/**
 * The shader text the app compiles from, in place of three's own: what `App.tsx` does before
 * the first program, in its order. Import it before anything that reads three's shaders as it
 * loads.
 */
import './shaderBaseline';
import { installAtmosphericFogChunks } from '../shaders/atmosphericFog';
import { installContactOcclusion } from '../shaders/contactOcclusion';
import { installDisplayToeToneMapping } from '../shaders/displayToeToneMapping';
import { installInteriorLighting } from '../shaders/interiorLighting';
import { installPunctualLightCulling } from '../shaders/punctualLightCulling';
import { installSunShadowChunks } from '../shaders/sunShadowChunks';

installAtmosphericFogChunks();
installPunctualLightCulling();
installInteriorLighting();
installDisplayToeToneMapping();
installSunShadowChunks();
installContactOcclusion();
