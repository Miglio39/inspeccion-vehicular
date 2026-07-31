const mysql = require('mysql2/promise');
const dotenv = require('dotenv');

dotenv.config();

// Crear pool de conexiones
const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'admin',
    database: process.env.DB_NAME || 'inspeccionvehicularnuevo',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 0
});

// ============================================
// FUNCIÓN PARA INSERTAR INICIO DE JORNADA 123
// ============================================
async function insertInspeccionInicio(data) {
    let connection;
    
    console.log('📦 Datos recibidos en insertInspeccionInicio:', data.placa);
    
    try {
        if (!data) throw new Error('Datos de inspección no recibidos');
        if (!data.placa) throw new Error('La placa del vehículo es requerida');
        if (!data.nombre_conductor) throw new Error('El nombre del conductor es requerido');
        
        connection = await pool.getConnection();
        await connection.beginTransaction();
        
        const kilometrajeEntrada = parseFloat(data.kilometraje_entrada) || 0;
        
        // Preparar datos para inicio de jornada
        const inspeccionData = {
            // Información básica
            fecha_inspeccion: data.fecha_inspeccion || new Date().toISOString().split('T')[0],
            hora_inspeccion: data.hora_inspeccion || new Date().toLocaleTimeString('es-ES', {hour: '2-digit', minute:'2-digit', hour12: false}),
            placa: (data.placa || '').toUpperCase().trim(),
            tipo_vehiculo: data.tipo_vehiculo || '',
            empresa: data.empresa || '',
            nombre_conductor: data.nombre_conductor || '',
            licencia_conductor: data.licencia_conductor || '',
            categoria_licencia: data.categoria_licencia || '',
            vigencia_licencia: data.vigencia_licencia || null,
            modelo_vehiculo: data.modelo || data.modelo_vehiculo || '',
            fecha_revision: data.fecha_revision || null,
            fecha_vencimiento_soat: data.fecha_vencimiento_soat || null,
            fecha_cambio_aceite: data.fecha_cambio_aceite || null,
            kilometraje_entrada: kilometrajeEntrada,
            kilometraje_salida: 0, 
            distancia_recorrida: 0, 
            
            // 🆕 NUEVOS CAMPOS DOCUMENTACIÓN
            doc_licencia_transito: data.doc_licencia_transito || null,
            doc_poliza_rcc: data.doc_poliza_rcc || null,
            doc_poliza_todo_riesgo: data.doc_poliza_todo_riesgo || null,
            doc_tarjeta_operacion: data.doc_tarjeta_operacion || null,

            // Defectos
            defecto_frontal: data.defecto_frontal === 'on' ? 1 : 0,
            defecto_trasero: data.defecto_trasero === 'on' ? 1 : 0,
            defecto_lateral_izq: data.defecto_lateral_izq === 'on' ? 1 : 0,
            defecto_lateral_der: data.defecto_lateral_der === 'on' ? 1 : 0,
            defecto_techo: data.defecto_techo === 'on' ? 1 : 0,
            defecto_interior: data.defecto_interior === 'on' ? 1 : 0,
            defecto_motor: data.defecto_motor === 'on' ? 1 : 0,
            defecto_chasis: data.defecto_chasis === 'on' ? 1 : 0,
            descripcion_defecto: data.descripcion_defecto || '',
            
            tiene_defectos: (
                data.defecto_frontal === 'on' || data.defecto_trasero === 'on' || 
                data.defecto_lateral_izq === 'on' || data.defecto_lateral_der === 'on' ||
                data.defecto_techo === 'on' || data.defecto_interior === 'on' ||
                data.defecto_motor === 'on' || data.defecto_chasis === 'on'
            ) ? 1 : 0,
            
            // Campos de chequeo (ACTUALIZADOS)
            nivel_refrigerante: data.nivel_refrigerante || 'NA',
            nivel_frenos: data.nivel_frenos || 'NA',
            nivel_aceite: data.nivel_aceite || 'NA',
            nivel_hidraulico: data.nivel_hidraulico || 'NA',
            nivel_agua: data.nivel_agua || 'NA',
            pedal_acelerador: data.pedal_acelerador || 'NA',
            pedal_clutch: data.pedal_clutch || 'NA',
            pedal_freno: data.pedal_freno || 'NA',
            luz_principales: data.luz_principales || 'NA',
            luz_direccionales: data.luz_direccionales || 'NA',
            luz_estacionarias: data.luz_estacionarias || 'NA',
            luz_stops: data.luz_stops || 'NA',
            luz_testigos: data.luz_testigos || 'NA',
            luz_reversa: data.luz_reversa || 'NA',
            luz_internas: data.luz_internas || 'NA',
            
            equipo_extintor: data.equipo_extintor || 'NA',
            equipo_fecha_extintor: data.equipo_fecha_extintor || 'NA',
            equipo_llanta: data.equipo_llanta || 'NA',
            equipo_senales: data.equipo_senales || 'NA',
            equipo_herramientas: data.equipo_herramientas || 'NA',
            equipo_botiquin: data.equipo_botiquin || 'NA',
            equipo_carreteras: data.equipo_carreteras || 'NA',     // 🆕
            equipo_ambiental: data.equipo_ambiental || 'NA',       // 🆕
            
            varios_llantas: data.varios_llantas || 'NA',
            varios_bateria: data.varios_bateria || 'NA',
            varios_rines: data.varios_rines || 'NA',
            varios_cinturones: data.varios_cinturones || 'NA',
            varios_pito_reversa: data.varios_pito_reversa || 'NA',
            varios_pito: data.varios_pito || 'NA',
            varios_freno_emergencia: data.varios_freno_emergencia || 'NA',
            varios_espejos: data.varios_espejos || 'NA',
            varios_carcasa: data.varios_carcasa || 'NA',
            varios_plumillas: data.varios_plumillas || 'NA',
            varios_tapizado: data.varios_tapizado || 'NA',
            varios_panoramico: data.varios_panoramico || 'NA',
            varios_radiotelefono: data.varios_radiotelefono || 'NA',
            varios_aire: data.varios_aire || 'NA',                         // 🆕
            varios_vidrios_laterales: data.varios_vidrios_laterales || 'NA', // 🆕
            varios_vidrio_trasero: data.varios_vidrio_trasero || 'NA',       // 🆕
            varios_tercer_stop: data.varios_tercer_stop || 'NA',             // 🆕
            
            // Observaciones
            obs_nivel_refrigerante: data.obs_nivel_refrigerante || '',
            obs_nivel_frenos: data.obs_nivel_frenos || '',
            obs_nivel_aceite: data.obs_nivel_aceite || '',
            obs_nivel_hidraulico: data.obs_nivel_hidraulico || '',
            obs_nivel_agua: data.obs_nivel_agua || '',
            obs_pedal_acelerador: data.obs_pedal_acelerador || '',
            obs_pedal_clutch: data.obs_pedal_clutch || '',
            obs_pedal_freno: data.obs_pedal_freno || '',
            obs_luz_principales: data.obs_luz_principales || '',
            obs_luz_direccionales: data.obs_luz_direccionales || '',
            obs_luz_estacionarias: data.obs_luz_estacionarias || '',
            obs_luz_stops: data.obs_luz_stops || '',
            obs_luz_testigos: data.obs_luz_testigos || '',
            obs_luz_reversa: data.obs_luz_reversa || '',
            obs_luz_internas: data.obs_luz_internas || '',
            obs_equipo_extintor: data.obs_equipo_extintor || '',
            obs_equipo_fecha_extintor: data.obs_equipo_fecha_extintor || '',
            obs_equipo_llanta: data.obs_equipo_llanta || '',
            obs_equipo_senales: data.obs_equipo_senales || '',
            obs_equipo_herramientas: data.obs_equipo_herramientas || '',
            obs_equipo_botiquin: data.obs_equipo_botiquin || '',
            obs_equipo_carreteras: data.obs_equipo_carreteras || '',       // 🆕
            obs_equipo_ambiental: data.obs_equipo_ambiental || '',         // 🆕
            obs_varios_llantas: data.obs_varios_llantas || '',
            obs_varios_bateria: data.obs_varios_bateria || '',
            obs_varios_rines: data.obs_varios_rines || '',
            obs_varios_cinturones: data.obs_varios_cinturones || '',
            obs_varios_pito_reversa: data.obs_varios_pito_reversa || '',
            obs_varios_pito: data.obs_varios_pito || '',
            obs_varios_freno_emergencia: data.obs_varios_freno_emergencia || '',
            obs_varios_espejos: data.obs_varios_espejos || '',
            obs_varios_carcasa: data.obs_varios_carcasa || '',
            obs_varios_plumillas: data.obs_varios_plumillas || '',
            obs_varios_tapizado: data.obs_varios_tapizado || '',
            obs_varios_panoramico: data.obs_varios_panoramico || '',
            obs_varios_radiotelefono: data.obs_varios_radiotelefono || '',
            obs_varios_aire: data.obs_varios_aire || '',                         // 🆕
            obs_varios_vidrios_laterales: data.obs_varios_vidrios_laterales || '', // 🆕
            obs_varios_vidrio_trasero: data.obs_varios_vidrio_trasero || '',       // 🆕
            obs_varios_tercer_stop: data.obs_varios_tercer_stop || '',             // 🆕
            
            observaciones_generales: data.observaciones_generales || '',
            
            // Firmas
            nombre_firma_conductor: data.nombre_firma_conductor || '',
            cc_conductor: data.cc_conductor || '',
            aceptacion_conductor: data.aceptacion_conductor === 'on' ? 1 : 0,
            firma_coordinador: null,
            cc_coordinador: null,
            aceptacion_coordinador: 0,
            
            fecha_salida: null,
            hora_salida: null,
            
            tipo_inspeccion: (data.hora_inspeccion || '12:00') < '12:00' ? 'mañana' : 'tarde',
            estado: 'pendiente', 
            
            inspector_id: data.usuario_id || 1,
            coordinador_id: 1, 
            
            total_bueno: 0,
            total_malo: 0,
            total_na: 0
        };
        
        // Calcular contadores
        const camposChequeo = [
            'nivel_refrigerante', 'nivel_frenos', 'nivel_aceite', 'nivel_hidraulico', 'nivel_agua',
            'pedal_acelerador', 'pedal_clutch', 'pedal_freno',
            'luz_principales', 'luz_direccionales', 'luz_estacionarias', 'luz_stops', 'luz_testigos', 
            'luz_reversa', 'luz_internas',
            'equipo_extintor', 'equipo_fecha_extintor', 'equipo_llanta', 'equipo_senales', 
            'equipo_herramientas', 'equipo_botiquin', 'equipo_carreteras', 'equipo_ambiental',
            'varios_llantas', 'varios_bateria', 'varios_rines', 'varios_cinturones', 
            'varios_pito_reversa', 'varios_pito', 'varios_freno_emergencia', 'varios_espejos', 
            'varios_carcasa', 'varios_plumillas', 'varios_tapizado', 'varios_panoramico', 
            'varios_radiotelefono', 'varios_aire', 'varios_vidrios_laterales', 'varios_vidrio_trasero', 'varios_tercer_stop'
        ];
        
        let totalBueno = 0, totalMalo = 0, totalNa = 0;
        camposChequeo.forEach(campo => {
            const valor = inspeccionData[campo];
            if (valor === 'BUENO') totalBueno++;
            else if (valor === 'MALO') totalMalo++;
            else if (valor === 'NA') totalNa++;
        });
        
        inspeccionData.total_bueno = totalBueno;
        inspeccionData.total_malo = totalMalo;
        inspeccionData.total_na = totalNa;
        
        // Generar código único
        const fecha = new Date();
        const codigo = `INS-${fecha.getFullYear()}${(fecha.getMonth()+1).toString().padStart(2, '0')}${fecha.getDate().toString().padStart(2, '0')}-${Math.random().toString(36).substr(2, 6).toUpperCase()}`;
        inspeccionData.codigo_inspeccion = codigo;
        
        // Columnas existentes actualizadas
        const columnasExistentes = [
            'codigo_inspeccion', 'fecha_inspeccion', 'hora_inspeccion', 'placa', 'tipo_vehiculo', 
            'empresa', 'nombre_conductor', 'licencia_conductor', 'categoria_licencia', 
            'vigencia_licencia', 'modelo_vehiculo', 'fecha_revision', 'fecha_vencimiento_soat', 
            'fecha_cambio_aceite', 'kilometraje_entrada', 'kilometraje_salida', 'distancia_recorrida',
            
            // Docs
            'doc_licencia_transito', 'doc_poliza_rcc', 'doc_poliza_todo_riesgo', 'doc_tarjeta_operacion',
            
            'fecha_salida', 'hora_salida',
            'defecto_frontal', 'defecto_trasero', 'defecto_lateral_izq', 'defecto_lateral_der',
            'defecto_techo', 'defecto_interior', 'defecto_motor', 'defecto_chasis',
            'descripcion_defecto', 'tiene_defectos',
            
            // Chequeo
            'nivel_refrigerante', 'nivel_frenos', 'nivel_aceite', 'nivel_hidraulico', 'nivel_agua',
            'pedal_acelerador', 'pedal_clutch', 'pedal_freno',
            'luz_principales', 'luz_direccionales', 'luz_estacionarias', 'luz_stops', 'luz_testigos',
            'luz_reversa', 'luz_internas',
            'equipo_extintor', 'equipo_fecha_extintor', 'equipo_llanta', 'equipo_senales', 
            'equipo_herramientas', 'equipo_botiquin', 'equipo_carreteras', 'equipo_ambiental',
            'varios_llantas', 'varios_bateria', 'varios_rines', 'varios_cinturones',
            'varios_pito_reversa', 'varios_pito', 'varios_freno_emergencia', 'varios_espejos',
            'varios_carcasa', 'varios_plumillas', 'varios_tapizado', 'varios_panoramico',
            'varios_radiotelefono', 'varios_aire', 'varios_vidrios_laterales', 'varios_vidrio_trasero', 'varios_tercer_stop',
            
            // Obs
            'obs_nivel_refrigerante', 'obs_nivel_frenos', 'obs_nivel_aceite', 'obs_nivel_hidraulico',
            'obs_nivel_agua', 'obs_pedal_acelerador', 'obs_pedal_clutch', 'obs_pedal_freno',
            'obs_luz_principales', 'obs_luz_direccionales', 'obs_luz_estacionarias', 'obs_luz_stops',
            'obs_luz_testigos', 'obs_luz_reversa', 'obs_luz_internas',
            'obs_equipo_extintor', 'obs_equipo_fecha_extintor', 'obs_equipo_llanta', 'obs_equipo_senales', 
            'obs_equipo_herramientas', 'obs_equipo_botiquin', 'obs_equipo_carreteras', 'obs_equipo_ambiental',
            'obs_varios_llantas', 'obs_varios_bateria', 'obs_varios_rines', 'obs_varios_cinturones',
            'obs_varios_pito_reversa', 'obs_varios_pito', 'obs_varios_freno_emergencia', 'obs_varios_espejos',
            'obs_varios_carcasa', 'obs_varios_plumillas', 'obs_varios_tapizado', 'obs_varios_panoramico',
            'obs_varios_radiotelefono', 'obs_varios_aire', 'obs_varios_vidrios_laterales', 'obs_varios_vidrio_trasero', 'obs_varios_tercer_stop',
            
            'observaciones_generales',
            'nombre_firma_conductor', 'cc_conductor', 'aceptacion_conductor',
            'firma_coordinador', 'cc_coordinador', 'aceptacion_coordinador',
            'tipo_inspeccion', 'estado',
            'inspector_id', 'coordinador_id',
            'total_bueno', 'total_malo', 'total_na'
        ];
        
        const filteredData = {};
        columnasExistentes.forEach(col => {
            if (inspeccionData[col] !== undefined) {
                filteredData[col] = inspeccionData[col];
            }
        });
        
        const columns = Object.keys(filteredData);
        const values = Object.values(filteredData);
        const placeholders = columns.map(() => '?').join(', ');
        
        const sql = `INSERT INTO inspecciones (${columns.join(', ')}) VALUES (${placeholders})`;
        
        const [result] = await connection.execute(sql, values);
        
        // Insertar vehículo
        try {
            await connection.execute(
                `INSERT IGNORE INTO vehiculos (placa, tipo_vehiculo, empresa_propietaria, estado) 
                 VALUES (?, ?, ?, 'activo')`,
                [inspeccionData.placa, inspeccionData.tipo_vehiculo, inspeccionData.empresa]
            );
        } catch (err) {
            console.log('⚠️ No se pudo insertar en tabla vehiculos:', err.message);
        }
        
        await connection.commit();
        
        return { success: true, id: result.insertId, codigo: codigo, message: 'Inicio de jornada registrado exitosamente' };
        
    } catch (error) {
        if (connection) await connection.rollback();
        console.error('❌ Error insertando inicio de jornada:', error.message);
        throw error;
    } finally {
        if (connection) connection.release();
    }
}


// Función deprecada (se mantiene por si acaso, pero redirige al nuevo flujo)
async function insertInspeccion(data) {
    console.log('⚠️ Redirigiendo insertInspeccion -> insertInspeccionInicio');
    return await insertInspeccionInicio(data);
}

// ============================================
// FUNCIÓN PARA COMPLETAR INSPECCIÓN (KM SALIDA)
// ============================================
async function completarInspeccion(id, data) {
    try {
        const kilometrajeSalida = parseFloat(data.kilometraje_salida) || 0;
        const fechaSalida = data.fecha_salida || new Date().toISOString().split('T')[0];
        const horaSalida = data.hora_salida || new Date().toLocaleTimeString('es-ES', {hour: '2-digit', minute:'2-digit', hour12: false});
        
        const [inspecciones] = await pool.execute(
            'SELECT tiene_defectos, total_bueno, total_malo, kilometraje_entrada FROM inspecciones WHERE id = ?',
            [id]
        );
        
        if (inspecciones.length === 0) throw new Error('Inspección no encontrada');
        const inspeccion = inspecciones[0];
        
        let nuevoEstado = 'pendiente';
        if (inspeccion.tiene_defectos || inspeccion.total_malo > 3) nuevoEstado = 'con_defectos';
        else if (inspeccion.total_malo === 0 && inspeccion.total_bueno > 0) nuevoEstado = 'aprobado';
        
        const distanciaRecorrida = kilometrajeSalida - inspeccion.kilometraje_entrada;
        
        const [result] = await pool.execute(
            `UPDATE inspecciones 
             SET kilometraje_salida = ?, distancia_recorrida = ?, fecha_salida = ?, hora_salida = ?, estado = ?, updated_at = NOW()
             WHERE id = ? AND (kilometraje_salida = 0 OR kilometraje_salida IS NULL)`,
            [kilometrajeSalida, distanciaRecorrida, fechaSalida, horaSalida, nuevoEstado, id]
        );
        
        return { success: result.affectedRows > 0, affectedRows: result.affectedRows };
    } catch (error) {
        console.error('Error completando inspección:', error);
        throw error;
    }
}

// ============================================
// FUNCIÓN PARA FIRMAR COMO COORDINADOR
// ============================================
async function firmarCoordinador(id, data) {
    try {
        const [result] = await pool.execute(
            `UPDATE inspecciones 
             SET firma_coordinador = ?, cc_coordinador = ?, aceptacion_coordinador = 1, fecha_firma_coordinador = NOW(), updated_at = NOW()
             WHERE id = ?`,
            [data.firma_coordinador, data.cc_coordinador, id]
        );
        return { success: result.affectedRows > 0, affectedRows: result.affectedRows };
    } catch (error) {
        console.error('Error firmando como coordinador:', error);
        throw error;
    }
}

async function testConnection() {
    try {
        const connection = await pool.getConnection();
        await connection.ping();
        connection.release();
        return { success: true, message: 'Conexión a MySQL establecida' };
    } catch (error) {
        return { success: false, message: 'Error de conexión: ' + error.message };
    }
}

async function getInspecciones(filters = {}) {
    try {
        let sql = 'SELECT * FROM inspecciones WHERE fecha_eliminacion IS NULL';
        const params = [];
        
        if (filters.placa) { sql += ' AND placa LIKE ?'; params.push(`%${filters.placa}%`); }
        if (filters.conductor) { sql += ' AND nombre_conductor LIKE ?'; params.push(`%${filters.conductor}%`); }
        if (filters.estado) { sql += ' AND estado = ?'; params.push(filters.estado); }
        if (filters.desde) { sql += ' AND fecha_inspeccion >= ?'; params.push(filters.desde); }
        if (filters.hasta) { sql += ' AND fecha_inspeccion <= ?'; params.push(filters.hasta); }
        
        sql += ' ORDER BY created_at DESC';
        const [rows] = await pool.execute(sql, params);
        return rows;
    } catch (error) {
        console.error('Error obteniendo inspecciones:', error);
        throw error;
    }
}

module.exports = {
    pool, testConnection, insertInspeccion, insertInspeccionInicio, completarInspeccion, firmarCoordinador, getInspecciones,
    query: async (sql, params) => { const [rows] = await pool.execute(sql, params); return rows; }
};