const puppeteer = require('puppeteer');
const path = require('path');
const ejs = require('ejs');
const fs = require('fs');
const db = require('../models/database');

const generarInformeDetallado = async (req, res) => {
    let browser = null; 
    
    try {
        const inspeccionId = req.params.id;
        console.log(`📄 Generando PDF para la inspección ID: ${inspeccionId}`);

        const [inspecciones] = await db.pool.execute(
            'SELECT * FROM inspecciones WHERE id = ? AND fecha_eliminacion IS NULL',
            [inspeccionId]
        );

        if (inspecciones.length === 0) {
            req.flash('error', 'La inspección no existe o fue eliminada.');
            return res.redirect('/ver-inspecciones');
        }

        const inspeccion = inspecciones[0];

        let logoSrc = '';
        try {
            const logoPath = path.join(__dirname, '../public/images/logo.png');
            if (fs.existsSync(logoPath)) {
                const logoBuffer = fs.readFileSync(logoPath);
                logoSrc = `data:image/png;base64,${logoBuffer.toString('base64')}`;
            }
        } catch (logoError) {
            console.error('❌ Error procesando el logo:', logoError.message);
        }

        // LISTA DE CHEQUEO ACTUALIZADA (Sin cruceta, gatos, etc. Y con los nuevos)
        const categorias = {
            niveles: [
                { label: 'Líquido refrigerante', valor: inspeccion.nivel_refrigerante, obs: inspeccion.obs_nivel_refrigerante },
                { label: 'Líquido de frenos', valor: inspeccion.nivel_frenos, obs: inspeccion.obs_nivel_frenos },
                { label: 'Aceite motor', valor: inspeccion.nivel_aceite, obs: inspeccion.obs_nivel_aceite },
                { label: 'Líquido hidráulico', valor: inspeccion.nivel_hidraulico, obs: inspeccion.obs_nivel_hidraulico },
                { label: 'Agua limpiavidrios', valor: inspeccion.nivel_agua, obs: inspeccion.obs_nivel_agua }
            ],
            pedales: [
                { label: 'Acelerador', valor: inspeccion.pedal_acelerador, obs: inspeccion.obs_pedal_acelerador },
                { label: 'Clutch/Embrague', valor: inspeccion.pedal_clutch, obs: inspeccion.obs_pedal_clutch },
                { label: 'Freno', valor: inspeccion.pedal_freno, obs: inspeccion.obs_pedal_freno }
            ],
            luces: [
                { label: 'Luces principales', valor: inspeccion.luz_principales, obs: inspeccion.obs_luz_principales },
                { label: 'Direccionales', valor: inspeccion.luz_direccionales, obs: inspeccion.obs_luz_direccionales },
                { label: 'Estacionarias', valor: inspeccion.luz_estacionarias, obs: inspeccion.obs_luz_estacionarias },
                { label: 'Stops/Frenos', valor: inspeccion.luz_stops, obs: inspeccion.obs_luz_stops },
                { label: 'Testigos tablero', valor: inspeccion.luz_testigos, obs: inspeccion.obs_luz_testigos },
                { label: 'Luz reversa', valor: inspeccion.luz_reversa, obs: inspeccion.obs_luz_reversa },
                { label: 'Luces internas', valor: inspeccion.luz_internas, obs: inspeccion.obs_luz_internas }
            ],
            equipo: [
                { label: 'Extintor (BC - ABC)', valor: inspeccion.equipo_extintor, obs: inspeccion.obs_equipo_extintor },
                { label: 'Fecha Venc. Extintor', valor: inspeccion.equipo_fecha_extintor, obs: inspeccion.obs_equipo_fecha_extintor },
                { label: 'Llanta de repuesto', valor: inspeccion.equipo_llanta, obs: inspeccion.obs_equipo_llanta },
                { label: 'Señales reflectivas', valor: inspeccion.equipo_senales, obs: inspeccion.obs_equipo_senales },
                { label: 'Caja herramientas', valor: inspeccion.equipo_herramientas, obs: inspeccion.obs_equipo_herramientas },
                { label: 'Botiquín', valor: inspeccion.equipo_botiquin, obs: inspeccion.obs_equipo_botiquin },
                { label: 'Kit de Carreteras', valor: inspeccion.equipo_carreteras, obs: inspeccion.obs_equipo_carreteras },
                { label: 'Kit Ambiental', valor: inspeccion.equipo_ambiental, obs: inspeccion.obs_equipo_ambiental }
            ],
            varios: [
                { label: 'Llantas', valor: inspeccion.varios_llantas, obs: inspeccion.obs_varios_llantas },
                { label: 'Batería', valor: inspeccion.varios_bateria, obs: inspeccion.obs_varios_bateria },
                { label: 'Rines', valor: inspeccion.varios_rines, obs: inspeccion.obs_varios_rines },
                { label: 'Cinturones', valor: inspeccion.varios_cinturones, obs: inspeccion.obs_varios_cinturones },
                { label: 'Pito reversa', valor: inspeccion.varios_pito_reversa, obs: inspeccion.obs_varios_pito_reversa },
                { label: 'Pito', valor: inspeccion.varios_pito, obs: inspeccion.obs_varios_pito },
                { label: 'Freno emergencia', valor: inspeccion.varios_freno_emergencia, obs: inspeccion.obs_varios_freno_emergencia },
                { label: 'Espejos', valor: inspeccion.varios_espejos, obs: inspeccion.obs_varios_espejos },
                { label: 'Carcasa luces', valor: inspeccion.varios_carcasa, obs: inspeccion.obs_varios_carcasa },
                { label: 'Plumillas', valor: inspeccion.varios_plumillas, obs: inspeccion.obs_varios_plumillas },
                { label: 'Tapizado', valor: inspeccion.varios_tapizado, obs: inspeccion.obs_varios_tapizado },
                { label: 'Panorámico', valor: inspeccion.varios_panoramico, obs: inspeccion.obs_varios_panoramico },
                { label: 'Radiotelefono', valor: inspeccion.varios_radiotelefono, obs: inspeccion.obs_varios_radiotelefono },
                { label: 'Aire Acondicionado', valor: inspeccion.varios_aire, obs: inspeccion.obs_varios_aire },
                { label: 'Vidrios Laterales', valor: inspeccion.varios_vidrios_laterales, obs: inspeccion.obs_varios_vidrios_laterales },
                { label: 'Vidrio Trasero', valor: inspeccion.varios_vidrio_trasero, obs: inspeccion.obs_varios_vidrio_trasero },
                { label: 'Tercer Stop', valor: inspeccion.varios_tercer_stop, obs: inspeccion.obs_varios_tercer_stop }
            ]
        };

        const templatePath = path.join(__dirname, '../views/pages/pdf-template.ejs');
        const html = await ejs.renderFile(templatePath, {
            inspeccion: inspeccion,
            categorias: categorias, 
            logoSrc: logoSrc, 
            fechaImpresion: new Date().toLocaleString('es-ES'),
            adminSolicitante: req.session.user.nombre_completo,
            formatoCodigo: process.env.FORMATO_CODIGO || 'GTH-F-75'
        });

        console.log('🚀 Iniciando motor PDF...');
        browser = await puppeteer.launch({
            headless: true, 
            args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
        });
        
        const page = await browser.newPage();
        await page.setContent(html, { waitUntil: 'networkidle0' });
        
        const pdfBytes = await page.pdf({
            format: 'Letter',
            printBackground: true,
            margin: { top: '10px', right: '10px', bottom: '10px', left: '10px' }
        });

        await browser.close();

        const pdfBuffer = Buffer.from(pdfBytes);

        console.log('✅ PDF generado exitosamente.');
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="Inspeccion_${inspeccion.placa}.pdf"`);
        res.end(pdfBuffer);

    } catch (error) {
        if (browser) await browser.close(); 
        console.error('🔥 Error crítico al generar PDF:', error);
        req.flash('error', 'Ocurrió un error al intentar generar el documento PDF.');
        res.redirect('/ver-inspecciones');
    }
};

module.exports = { generarInformeDetallado };