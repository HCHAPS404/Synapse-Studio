# Experimento: toolchain IEC 61131-3 propio para el MP2600iec

Carpeta aislada para el experimento de un compilador y empaquetador propios que
generen código IEC 61131-3 (ST) para el controlador Yaskawa MP2600iec, usando NEURON
y SYNAPSE como lenguaje y framework.

## Alcance

- Trabajo permitido: documentación pública del fabricante, manuales, especificaciones
  IEC 61131-3, lo que observe el propio banco sobre el equipo que es de tu propiedad,
  y código propio del compilador y el empaquetador.
- Fuera de alcance: decompilar, desensamblar o extraer código de MotionWorks IEC o de
  firmware del controlador, eludir licencias o protecciones de acceso, y cualquier
  escritura en el controlador que no esté validada.

## Estado de partida

- El modelo del controlador ya existe en `devices/plcs/yaskawa_mp2600iec.toml`.
- Neuron ya emite ST para el perfil `yaskawa` (`neuron emit st --profile yaskawa`),
  que se importa a MotionWorks IEC. Ese es el camino vigente.

## Plan por fases

1. Recopilar la documentación pública del MP2600iec y de IEC 61131-3 que aplique.
2. Definir el subconjunto de ST y de tipos de datos que el perfil admite.
3. Generar ST desde NEURON y validarlo contra el simulador (gemelo digital).
4. Empaquetar solo como artefacto revisable. No cargar nada en el controlador sin una
   validación explícita en banco.

## Seguridad

El E-STOP cableado del panel es la autoridad de seguridad. Ningún código generado aquí
se considera seguro hasta validarse en banco con el servomotor desacoplado.
