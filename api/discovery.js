import { getAuthenticatedUser, withUserTransaction } from "../lib/user-db.js";
import { createHash, randomUUID } from "node:crypto";
import { detectImageFormat, parseFitsHeader, validateRasterSignature } from "../lib/discovery-image.js";
import { validateTANWcs } from "../lib/discovery-astrometry.js";
import { rankPredictedMatches } from "../lib/discovery-jpl-match.js";
import { discoveryBucket, presignDiscoveryUpload, inspectDiscoveryObject, readDiscoveryHeader, presignDiscoveryDownload } from "../lib/discovery-storage.js";

const jsonBody = (body) => typeof body === "string" ? JSON.parse(body) : body || {};
const isoDate = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

export default async function handler(req, res) {
  try {
    const user = await getAuthenticatedUser(req);
    if (!user) return res.status(401).json({ error: "Authentication required" });

    if (req.method === "GET") {
      const data = await withUserTransaction(user.id, async (db) => {
        const [candidates, sessions, observations, images, matches] = await Promise.all([
          db.query(`select c.id, c.candidate_type, c.provisional_name, c.status, c.source,
                          c.external_designation, c.first_detected_at, c.notes, c.created_at, c.updated_at,
                          count(o.id)::int as observation_count,
                          max(o.observed_at) as last_observed_at
                   from discovery_candidates c
                   left join discovery_observations o on o.candidate_id = c.id and o.user_id = c.user_id
                   where c.user_id = $1
                   group by c.id
                   order by c.updated_at desc limit 100`, [user.id]),
          db.query(`select id, session_name, site_name, latitude, longitude, elevation_m,
                          instrument, camera, started_at, ended_at, conditions, created_at
                   from discovery_sessions where user_id = $1 order by started_at desc limit 50`, [user.id]),
          db.query(`select id, candidate_id, session_id, observed_at, ra_deg, dec_deg,
                          positional_uncertainty_arcsec, magnitude, photometric_band, coordinate_frame, equinox,
                          measurement_method, source_reference, notes, created_at
                   from discovery_observations where user_id = $1 order by observed_at desc limit 200`, [user.id]),
          db.query(`select id,candidate_id,observation_id,file_name,media_type,byte_size,sha256,captured_at,image_format,
                          upload_status,fits_valid,fits_header,plate_solve_status,plate_solve_job_id,plate_solve_result,wcs_header,wcs_downloaded_at,created_at
                   from discovery_images where user_id = $1 order by created_at desc limit 100`, [user.id]),
          db.query(`select id,candidate_id,observation_id,catalogue,matched_designation,angular_separation_arcsec,match_status,queried_at,response_metadata
                   from discovery_matches where user_id=$1 order by queried_at desc limit 200`,[user.id])
        ]);
        return { candidates: candidates.rows, sessions: sessions.rows, observations: observations.rows, images: images.rows, matches: matches.rows, plateSolveConfigured: Boolean(process.env.ASTROMETRY_NET_API_KEY) };
      });
      return res.status(200).json({ ...data, private: true, schemaVersion: "discovery.v1" });
    }

    if (req.method === "POST") {
      const body = jsonBody(req.body);
      const action = String(body.action || "");
      if (action === "prepare-image-upload") {
        const fileName = String(body.fileName || "").replace(/[\\/]/g, "_").slice(0, 180);
        const mediaType = String(body.mediaType || "application/octet-stream").toLowerCase().slice(0, 120);
        const format = detectImageFormat(fileName, mediaType);
        const byteSize = Number(body.byteSize);
        const candidateId = body.candidateId ? String(body.candidateId) : null;
        const observationId = body.observationId ? String(body.observationId) : null;
        const capturedAt = body.capturedAt ? isoDate(body.capturedAt) : null;
        const checksum = String(body.sha256 || "").toLowerCase();
        if (!fileName || !format || !Number.isSafeInteger(byteSize) || byteSize < (format === "fits" ? 2880 : 1) || byteSize > 100 * 1024 * 1024) {
          return res.status(400).json({ error: "Choose a supported FITS/PNG/JPEG/WebP image up to 100 MB." });
        }
        if ((candidateId && !/^[0-9a-f-]{36}$/i.test(candidateId)) || (observationId && !/^[0-9a-f-]{36}$/i.test(observationId)) || (body.capturedAt && !capturedAt) || (checksum && !/^[a-f0-9]{64}$/.test(checksum))) {
          return res.status(400).json({ error: "Invalid candidate, observation, capture time or SHA-256 metadata." });
        }
        const bucketName = discoveryBucket();
        const ownerPrefix = createHash("sha256").update(user.id).digest("hex").slice(0, 20);
        const objectId = randomUUID();
        const extension = format === "jpeg" ? "jpg" : format === "fits" ? (fileName.toLowerCase().endsWith(".fz") ? "fits.fz" : "fits") : format;
        const objectKey = "users/" + ownerPrefix + "/discovery/" + objectId + "." + extension;
        const row = await withUserTransaction(user.id, async (db) => {
          if (candidateId) {
            const owned = await db.query("select id from discovery_candidates where id=$1::uuid and user_id=$2", [candidateId,user.id]);
            if (!owned.rowCount) return null;
          }
          if (observationId) {
            const owned = await db.query("select id,candidate_id from discovery_observations where id=$1::uuid and user_id=$2", [observationId,user.id]);
            if (!owned.rowCount || (candidateId && owned.rows[0].candidate_id !== candidateId)) return null;
          }
          const result = await db.query(
            "insert into discovery_images (user_id,candidate_id,observation_id,file_name,media_type,byte_size,sha256,storage_key,storage_bucket,captured_at,metadata,image_format,upload_status) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,'pending') returning id,file_name,media_type,byte_size,sha256,captured_at,image_format,upload_status,created_at",
            [user.id,candidateId,observationId,fileName,mediaType,byteSize,checksum||null,objectKey,bucketName,capturedAt,
             JSON.stringify({ checksumSource: checksum ? "client-computed" : null, originalName: fileName }),format]
          );
          return result.rows[0];
        });
        if (!row) return res.status(404).json({ error: "Candidate or observation was not found in your private workspace." });
        try {
          const upload = await presignDiscoveryUpload(objectKey, mediaType, byteSize);
          return res.status(201).json({ image: row, upload });
        } catch (error) {
          await withUserTransaction(user.id, db => db.query("update discovery_images set upload_status='failed' where id=$1::uuid and user_id=$2",[row.id,user.id]));
          throw error;
        }
      }

      if (action === "confirm-image-upload") {
        const imageId = String(body.imageId || "");
        if (!/^[0-9a-f-]{36}$/i.test(imageId)) return res.status(400).json({ error: "Valid imageId is required." });
        const image = await withUserTransaction(user.id, async db => {
          const result = await db.query("select * from discovery_images where id=$1::uuid and user_id=$2",[imageId,user.id]);
          return result.rows[0] || null;
        });
        if (!image) return res.status(404).json({ error: "Image not found in your private workspace." });
        if (image.upload_status === "validated") return res.status(200).json({ image, alreadyValidated: true });
        try {
          const head = await inspectDiscoveryObject(image.storage_key);
          if (Number(head.ContentLength) !== Number(image.byte_size) || String(head.ContentType || "").toLowerCase() !== String(image.media_type).toLowerCase()) {
            throw new Error("Uploaded file size or content type does not match the upload declaration.");
          }
          const sample = await readDiscoveryHeader(image.storage_key, image.image_format === "fits" ? 131072 : 16);
          let fitsHeader = {};
          if (image.image_format === "fits") {
            fitsHeader = parseFitsHeader(sample,{headerOnly:true,maxHeaderBytes:131072});
            if (Number(image.byte_size) % 2880 !== 0 || fitsHeader.headerBytes + fitsHeader.expectedDataBytes > Number(image.byte_size)) {
              throw new Error("FITS pixel data is truncated or inconsistent with the declared dimensions.");
            }
          } else if (!validateRasterSignature(sample,image.image_format)) {
            throw new Error("File signature does not match the selected PNG, JPEG or WebP format.");
          }
          const updated = await withUserTransaction(user.id, async db => {
            const result = await db.query(
              "update discovery_images set upload_status='validated',fits_valid=$1,fits_header=$2::jsonb,metadata=metadata || $3::jsonb where id=$4::uuid and user_id=$5 returning id,file_name,media_type,byte_size,sha256,captured_at,image_format,upload_status,fits_valid,fits_header,plate_solve_status,created_at",
              [image.image_format === "fits" ? true : null,JSON.stringify(fitsHeader),JSON.stringify({validatedAt:new Date().toISOString(),validation:"header-and-signature",storageEtag:head.ETag||null}),imageId,user.id]
            );
            return result.rows[0];
          });
          return res.status(200).json({ image: updated });
        } catch (error) {
          await withUserTransaction(user.id, db => db.query(
            "update discovery_images set upload_status='failed',metadata=metadata || $1::jsonb where id=$2::uuid and user_id=$3",
            [JSON.stringify({validationError:String(error.message).slice(0,300)}),imageId,user.id]
          ));
          return res.status(422).json({ error: error.message || "Image validation failed." });
        }
      }

      if (action === "download-image") {
        const imageId = String(body.imageId || "");
        if (!/^[0-9a-f-]{36}$/i.test(imageId)) return res.status(400).json({ error: "Valid imageId is required." });
        const image = await withUserTransaction(user.id, async db => {
          const result = await db.query("select storage_key,upload_status,metadata from discovery_images where id=$1::uuid and user_id=$2",[imageId,user.id]);
          return result.rows[0] || null;
        });
        if (!image || image.upload_status !== "validated") return res.status(404).json({ error: "Validated image not found." });
        const current = await inspectDiscoveryObject(image.storage_key);
        if (image.metadata?.storageEtag && current.ETag !== image.metadata.storageEtag) {
          return res.status(409).json({ error: "Stored evidence changed after validation. Re-upload and validate it again." });
        }
        const url = await presignDiscoveryDownload(image.storage_key);
        return res.status(200).json({ url, expiresInSeconds: 300 });
      }

      if (action === "plate-solve") {
        const imageId = String(body.imageId || "");
        const apiKey = process.env.ASTROMETRY_NET_API_KEY;
        if (!apiKey) return res.status(503).json({ error: "Plate solving is not configured yet. Add ASTROMETRY_NET_API_KEY to this Preview deployment to enable Astrometry.net." });
        if (!/^[0-9a-f-]{36}$/i.test(imageId)) return res.status(400).json({ error: "Valid imageId is required." });
        const image = await withUserTransaction(user.id, async db => {
          const result = await db.query("select * from discovery_images where id=$1::uuid and user_id=$2",[imageId,user.id]);
          return result.rows[0] || null;
        });
        if (!image || image.upload_status !== "validated") return res.status(404).json({ error: "Validated private image not found." });
        const currentObject = await inspectDiscoveryObject(image.storage_key);
        if (image.metadata?.storageEtag && currentObject.ETag !== image.metadata.storageEtag) {
          return res.status(409).json({ error: "Stored evidence changed after validation. Re-upload and validate it again before plate solving." });
        }
        if (image.plate_solve_submission_id) return res.status(200).json({ status:image.plate_solve_status,submissionId:image.plate_solve_submission_id,message:"A plate-solving submission already exists for this image." });
        const signedImageUrl = await presignDiscoveryDownload(image.storage_key,900);
        const loginBody = new URLSearchParams({ "request-json": JSON.stringify({ apikey: apiKey }) });
        const loginResponse = await fetch("https://nova.astrometry.net/api/login",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:loginBody,signal:AbortSignal.timeout(30000)});
        const login = await loginResponse.json();
        if (!loginResponse.ok || login.status !== "success" || !login.session) return res.status(502).json({ error:"Astrometry.net authentication failed. Check the configured API key." });
        const uploadBody = new URLSearchParams({ "request-json": JSON.stringify({session:login.session,url:signedImageUrl,publicly_visible:"n",allow_modifications:"d",allow_commercial_use:"d"}) });
        const uploadResponse = await fetch("https://nova.astrometry.net/api/url_upload",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:uploadBody,signal:AbortSignal.timeout(30000)});
        const submission = await uploadResponse.json();
        if (!uploadResponse.ok || submission.status !== "success" || !submission.subid) return res.status(502).json({ error:"Astrometry.net did not accept the image submission." });
        await withUserTransaction(user.id,db=>db.query(
          "update discovery_images set plate_solve_status='queued',plate_solve_submission_id=$1,plate_solve_result=$2::jsonb where id=$3::uuid and user_id=$4",
          [String(submission.subid),JSON.stringify({provider:"Astrometry.net",submittedAt:new Date().toISOString(),visibility:"private-requested"}),imageId,user.id]
        ));
        return res.status(202).json({ status:"queued",submissionId:String(submission.subid),message:"Image submitted privately to Astrometry.net for astrometric calibration." });
      }

      if (action === "fetch-wcs") {
        const imageId=String(body.imageId||"");
        if(!/^[0-9a-f-]{36}$/i.test(imageId))return res.status(400).json({error:"Valid imageId is required."});
        const image=await withUserTransaction(user.id,async db=>{
          const r=await db.query("select id,upload_status,plate_solve_status,plate_solve_job_id,wcs_header,wcs_downloaded_at from discovery_images where id=$1::uuid and user_id=$2",[imageId,user.id]);
          return r.rows[0]||null;
        });
        if(!image||image.upload_status!=="validated")return res.status(404).json({error:"Validated private image not found."});
        if(image.plate_solve_status!=="solved"||!image.plate_solve_job_id)return res.status(409).json({error:"A completed Astrometry.net solution is required before retrieving its WCS file."});
        if(image.wcs_header&&Object.keys(image.wcs_header).length>0)return res.status(200).json({stored:true,downloadedAt:image.wcs_downloaded_at,header:image.wcs_header});
        const response=await fetch("https://nova.astrometry.net/wcs_file/"+encodeURIComponent(image.plate_solve_job_id),{signal:AbortSignal.timeout(30000)});
        if(!response.ok)return res.status(502).json({error:"Astrometry.net WCS file could not be retrieved ("+response.status+")."});
        const declared=Number(response.headers.get("content-length")||0);
        if(declared>2*1024*1024)return res.status(413).json({error:"Astrometry.net WCS header exceeds the 2 MB safety limit."});
        const bytes=new Uint8Array(await response.arrayBuffer());
        if(bytes.byteLength>2*1024*1024)return res.status(413).json({error:"Astrometry.net WCS header exceeds the 2 MB safety limit."});
        const parsed=parseFitsHeader(bytes,{headerOnly:true,maxHeaderBytes:131072,includeCards:true});
        const cards=parsed.cards||{};
        const matrix=validateTANWcs(cards);
        const header={...cards,_validation:{projection:"TAN/TAN-SIP",pixelScaleArcsec:matrix.pixelScaleArcsec,validatedAt:new Date().toISOString(),provider:"Astrometry.net WCS FITS"}};
        await withUserTransaction(user.id,db=>db.query("update discovery_images set wcs_header=$1::jsonb,wcs_downloaded_at=now() where id=$2::uuid and user_id=$3",[JSON.stringify(header),imageId,user.id]));
        return res.status(200).json({stored:true,header,downloadedAt:new Date().toISOString(),pixelScaleArcsec:matrix.pixelScaleArcsec});
      }
      if (action === "plate-solve-status") {
        const imageId = String(body.imageId || "");
        if (!/^[0-9a-f-]{36}$/i.test(imageId)) return res.status(400).json({ error: "Valid imageId is required." });
        const image = await withUserTransaction(user.id, async db => {
          const result = await db.query("select id,plate_solve_status,plate_solve_submission_id,plate_solve_job_id,plate_solve_result from discovery_images where id=$1::uuid and user_id=$2",[imageId,user.id]);
          return result.rows[0] || null;
        });
        if (!image) return res.status(404).json({ error: "Image not found." });
        if (!image.plate_solve_submission_id) return res.status(409).json({ error: "No plate-solving submission exists for this image." });
        if (["solved","failed"].includes(image.plate_solve_status)) return res.status(200).json({ status:image.plate_solve_status,result:image.plate_solve_result });
        const submissionResponse = await fetch("https://nova.astrometry.net/api/submissions/" + encodeURIComponent(image.plate_solve_submission_id),{signal:AbortSignal.timeout(20000)});
        if (!submissionResponse.ok) return res.status(502).json({ error:"Unable to retrieve Astrometry.net submission status." });
        const submission = await submissionResponse.json();
        const jobId = Array.isArray(submission.jobs) && submission.jobs.length ? String(submission.jobs[0]) : null;
        if (!jobId) return res.status(200).json({ status:"queued",message:"Astrometry.net has not started a solver job yet." });
        const jobResponse = await fetch("https://nova.astrometry.net/api/jobs/" + encodeURIComponent(jobId),{signal:AbortSignal.timeout(20000)});
        if (!jobResponse.ok) return res.status(502).json({ error:"Unable to retrieve solver job status." });
        const job = await jobResponse.json();
        if (job.status === "success") {
          const calibrationResponse = await fetch("https://nova.astrometry.net/api/jobs/" + encodeURIComponent(jobId) + "/calibration/",{signal:AbortSignal.timeout(20000)});
          if (!calibrationResponse.ok) return res.status(502).json({ error:"Solver finished but calibration could not be retrieved." });
          const calibration = await calibrationResponse.json();
          const result = { provider:"Astrometry.net",jobId,centerRaDeg:calibration.ra,centerDecDeg:calibration.dec,pixelScaleArcsec:calibration.pixscale,orientationDeg:calibration.orientation,parity:calibration.parity,fieldRadiusDeg:calibration.radius,solvedAt:new Date().toISOString(),note:"Field-centre calibration, not the candidate object's measured astrometry." };
          await withUserTransaction(user.id,db=>db.query("update discovery_images set plate_solve_status='solved',plate_solve_job_id=$1,plate_solve_result=$2::jsonb where id=$3::uuid and user_id=$4",[jobId,JSON.stringify(result),imageId,user.id]));
          return res.status(200).json({status:"solved",result});
        }
        if (job.status === "failure" || job.status === "error") {
          const result = {provider:"Astrometry.net",jobId,status:job.status,failedAt:new Date().toISOString()};
          await withUserTransaction(user.id,db=>db.query("update discovery_images set plate_solve_status='failed',plate_solve_job_id=$1,plate_solve_result=$2::jsonb where id=$3::uuid and user_id=$4",[jobId,JSON.stringify(result),imageId,user.id]));
          return res.status(200).json({status:"failed",result});
        }
        await withUserTransaction(user.id,db=>db.query("update discovery_images set plate_solve_status='solving',plate_solve_job_id=$1 where id=$2::uuid and user_id=$3",[jobId,imageId,user.id]));
        return res.status(200).json({status:"solving",jobId});
      }


      if (action === "target-crossmatch") {
        const observationId=String(body.observationId||"");
        const magnitudeLimit=body.magnitudeLimit==null||body.magnitudeLimit===""?22:Number(body.magnitudeLimit);
        if(!/^[0-9a-f-]{36}$/i.test(observationId)) return res.status(400).json({error:"Valid observationId is required."});
        if(!Number.isFinite(magnitudeLimit)||magnitudeLimit<5||magnitudeLimit>30) return res.status(400).json({error:"Magnitude limit must be between 5 and 30."});
        const observation=await withUserTransaction(user.id,async db=>{
          const r=await db.query(
            "select o.id,o.candidate_id,o.session_id,o.observed_at,o.ra_deg,o.dec_deg,o.positional_uncertainty_arcsec,o.coordinate_frame,s.latitude,s.longitude,s.elevation_m from discovery_observations o join discovery_sessions s on s.id=o.session_id and s.user_id=o.user_id and s.started_at<=o.observed_at and (s.ended_at is null or s.ended_at>=o.observed_at) where o.id=$1::uuid and o.user_id=$2",
            [observationId,user.id]
          );
          return r.rows[0]||null;
        });
        if(!observation) return res.status(404).json({error:"Observation or its linked observing session was not found."});
        if(observation.ra_deg==null||observation.dec_deg==null) return res.status(409).json({error:"This observation has no measured RA/Dec."});
        if(observation.coordinate_frame!=="ICRS") return res.status(409).json({error:"Per-target JPL matching currently requires ICRS coordinates. FK5/apparent/unspecified frames need a documented frame conversion before comparison."});
        const latitude=Number(observation.latitude),longitude=Number(observation.longitude),altitudeM=observation.elevation_m==null?0:Number(observation.elevation_m);
        if(!Number.isFinite(latitude)||latitude < -90||latitude>90||!Number.isFinite(longitude)||longitude < -180||longitude>180||!Number.isFinite(altitudeM)||altitudeM < -500||altitudeM>10000) return res.status(409).json({error:"The linked observing session has missing or invalid geodetic site coordinates."});
        const observedAt=new Date(observation.observed_at),ra=Number(observation.ra_deg),dec=Number(observation.dec_deg);
        const sex=(value,isRa=false)=>{
          const sign=value<0?"M":"",absolute=Math.abs(value),total=isRa?absolute/15:absolute;
          const h=Math.floor(total),m=Math.floor((total-h)*60),sec=((total-h)*60-m)*60;
          return sign+String(h).padStart(2,"0")+"-"+String(m).padStart(2,"0")+"-"+sec.toFixed(2).padStart(5,"0");
        };
        const jplPredictionTime=new Date(Math.round(observedAt.getTime()/1000)*1000);
        const obsTime=jplPredictionTime.toISOString().replace("T","_").replace(/\.\d{3}Z$/,"");
        const searchHalfWidthDeg=0.05;
        const raHalfWidth=Math.min(180,searchHalfWidthDeg/Math.max(Math.abs(Math.cos(dec*Math.PI/180)),1e-6));
        const paramsFor=kind=>{
          const q=new URLSearchParams({
            "sb-kind":kind,lat:String(latitude),lon:String(longitude),alt:String(altitudeM/1000),
            "obs-time":obsTime,"fov-ra-center":sex(ra,true),"fov-dec-center":sex(dec),
            "fov-ra-hwidth":String(raHalfWidth),"fov-dec-hwidth":String(searchHalfWidthDeg),
            "vmag-lim":String(magnitudeLimit),"mag-required":"true","two-pass":"true",
            "suppress-first-pass":"true","req-elem":"false"
          });
          return "https://ssd-api.jpl.nasa.gov/sb_ident.api?"+q.toString();
        };
        const [asteroids,comets]=await Promise.all(["a","c"].map(async kind=>{
          const response=await fetch(paramsFor(kind),{signal:AbortSignal.timeout(60000)});
          const payload=await response.json().catch(()=>({}));
          if(!response.ok||payload.error) throw new Error("JPL target query failed ("+response.status+"): "+String(payload.error||"service unavailable").slice(0,220));
          if(payload.signature?.version!=="1.1") throw new Error("Unsupported JPL SB Ident response version: "+String(payload.signature?.version||"missing"));
          const fields=payload.fields_second||[],rows=payload.data_second_pass||[];
          if(!fields.length) throw new Error("JPL response omitted the high-fidelity second-pass fields.");
          const index=Object.fromEntries(fields.map((field,i)=>[field,i]));
          const required=["Object name","Astrometric RA (hh:mm:ss)",'Astrometric Dec (dd mm\'ss")'];
          if(required.some(field=>index[field]===undefined)) throw new Error("JPL response schema changed; required astrometric fields are missing.");
          return {
            kind,version:payload.signature.version,source:payload.signature.source||"NASA/JPL Small-Body Identification API",
            observer:payload.observer||null,
            objects:rows.map(row=>({
              designation:row[index["Object name"]]||"Unlabelled catalogue object",
              ra:row[index["Astrometric RA (hh:mm:ss)"]]||null,
              dec:row[index['Astrometric Dec (dd mm\'ss")']]||null,
              visualMagnitude:Number(row[index["Visual magnitude (V)"]]),
              raRateDegPerSec:Number(row[index["RA rate (deg/s)"]]),
              decRateDegPerSec:Number(row[index["Dec rate (deg/s)"]])
            })).filter(x=>x.ra&&x.dec)
          };
        }));
        const all=[...asteroids.objects.map(x=>({...x,kind:"asteroid"})),...comets.objects.map(x=>({...x,kind:"comet"}))];
        const ranked=rankPredictedMatches({raDeg:ra,decDeg:dec,uncertaintyArcsec:observation.positional_uncertainty_arcsec,objects:all});
        const nearby=ranked.matches.filter(x=>x.separationArcsec<=searchHalfWidthDeg*3600*Math.SQRT2).slice(0,100);
        const result={
          observationId,provider:"NASA/JPL Small-Body Identification API",apiVersion:"1.1",
          queriedAt:new Date().toISOString(),observationTime:observedAt.toISOString(),
          jplPredictionTimeUtc:jplPredictionTime.toISOString(),timestampRoundingOffsetMs:jplPredictionTime.getTime()-observedAt.getTime(),
          measuredPosition:{raDeg:ra,decDeg:dec,coordinateFrame:observation.coordinate_frame,centroidUncertaintyArcsec:observation.positional_uncertainty_arcsec},
          observer:{latitude,longitude,altitudeM},magnitudeLimit,searchHalfWidthDeg,
          provisionalToleranceArcsec:ranked.toleranceArcsec,
          asteroids:nearby.filter(x=>x.kind==="asteroid"),comets:nearby.filter(x=>x.kind==="comet"),
          method:"two-pass high-fidelity JPL SB Ident prediction queried around the individual measured ICRS target coordinate and exact observation time",
          caveat:"Possible matches are screening candidates only. JPL SB Ident accepts whole-second UTC time, so the stored exposure timestamp is rounded to the nearest second for prediction. The tolerance includes a 5-arcsecond minimum or 3× the supplied centroid-only uncertainty (capped at 60 arcseconds); it does not include WCS residuals, reference-catalogue errors, optical distortion, exposure timing uncertainty or other systematics. No object is automatically confirmed."
        };
        await withUserTransaction(user.id,async db=>{
          await db.query("delete from discovery_matches where observation_id=$1::uuid and user_id=$2 and catalogue='NASA/JPL SB Ident target' ",[observationId,user.id]);
          const matched=[...result.asteroids,...result.comets];
          if(!matched.some(x=>x.provisionalStatus==="possible_match")){
            await db.query(
              "insert into discovery_matches (user_id,candidate_id,observation_id,catalogue,match_status,response_metadata) values ($1,$2,$3::uuid,'NASA/JPL SB Ident target','no_match',$4::jsonb)",
              [user.id,observation.candidate_id,observationId,JSON.stringify({queriedAt:result.queriedAt,observationTime:result.observationTime,jplPredictionTimeUtc:result.jplPredictionTimeUtc,timestampRoundingOffsetMs:result.timestampRoundingOffsetMs,measuredPosition:result.measuredPosition,searchHalfWidthDeg,provisionalToleranceArcsec:ranked.toleranceArcsec,method:result.method,caveat:result.caveat,nearbyUnreviewed:matched.length})]
            );
          }
          for(const match of matched){
            await db.query(
              "insert into discovery_matches (user_id,candidate_id,observation_id,catalogue,matched_designation,angular_separation_arcsec,match_status,response_metadata) values ($1,$2,$3::uuid,'NASA/JPL SB Ident target',$4,$5,$6,$7::jsonb)",
              [user.id,observation.candidate_id,observationId,match.designation,match.separationArcsec,match.provisionalStatus,
                JSON.stringify({kind:match.kind,predictedRaDeg:match.predictedRaDeg,predictedDecDeg:match.predictedDecDeg,ra:match.ra,dec:match.dec,visualMagnitude:Number.isFinite(match.visualMagnitude)?match.visualMagnitude:null,raRateDegPerSec:Number.isFinite(match.raRateDegPerSec)?match.raRateDegPerSec:null,decRateDegPerSec:Number.isFinite(match.decRateDegPerSec)?match.decRateDegPerSec:null,queriedAt:result.queriedAt,observationTime:result.observationTime,jplPredictionTimeUtc:result.jplPredictionTimeUtc,timestampRoundingOffsetMs:result.timestampRoundingOffsetMs,provisionalToleranceArcsec:ranked.toleranceArcsec,apiVersion:"1.1",caveat:result.caveat})]
            );
          }
        });
        return res.status(200).json(result);
      }

      if (action === "catalogue-crossmatch") {
        const imageId=String(body.imageId||"");
        const latitude=Number(body.latitude),longitude=Number(body.longitude),altitudeM=body.altitudeM==null||body.altitudeM===""?0:Number(body.altitudeM);
        const magnitudeLimit=body.magnitudeLimit==null||body.magnitudeLimit===""?22:Number(body.magnitudeLimit);
        if(!/^[0-9a-f-]{36}$/i.test(imageId)) return res.status(400).json({error:"Valid imageId is required."});
        if(!Number.isFinite(latitude)||latitude < -90||latitude>90||!Number.isFinite(longitude)||longitude < -180||longitude>180||!Number.isFinite(altitudeM)||altitudeM < -500||altitudeM>10000) return res.status(400).json({error:"Valid observing-site latitude, longitude and altitude are required."});
        if(!Number.isFinite(magnitudeLimit)||magnitudeLimit<5||magnitudeLimit>30) return res.status(400).json({error:"Magnitude limit must be between 5 and 30."});
        const image=await withUserTransaction(user.id,async db=>{
          const r=await db.query("select id,candidate_id,captured_at,upload_status,storage_key,metadata,plate_solve_status,plate_solve_result from discovery_images where id=$1::uuid and user_id=$2",[imageId,user.id]);
          return r.rows[0]||null;
        });
        if(!image||image.upload_status!=="validated") return res.status(404).json({error:"Validated private image not found."});
        if(!image.candidate_id) return res.status(409).json({error:"Link this image to a candidate before saving catalogue comparisons."});
        if(image.plate_solve_status!=="solved"||image.plate_solve_result?.centerRaDeg==null||image.plate_solve_result?.centerDecDeg==null||!Number(image.plate_solve_result.fieldRadiusDeg)) return res.status(409).json({error:"A successful plate solution with field centre and field radius is required."});
        if(!image.captured_at) return res.status(409).json({error:"This image has no observation timestamp. Add the capture time and re-upload the evidence."});
        const object=await inspectDiscoveryObject(image.storage_key);
        if(image.metadata?.storageEtag&&object.ETag!==image.metadata.storageEtag) return res.status(409).json({error:"Stored evidence changed after validation. Re-upload it before catalogue comparison."});
        const observedAt=new Date(image.captured_at);
        if(Number.isNaN(observedAt.getTime())) return res.status(400).json({error:"Image capture timestamp is invalid."});
        const calibration=image.plate_solve_result;
        const ra=Number(calibration.centerRaDeg),dec=Number(calibration.centerDecDeg),radius=Number(calibration.fieldRadiusDeg);
        if(!Number.isFinite(ra)||ra<0||ra>=360||!Number.isFinite(dec)||dec < -90||dec>90||!Number.isFinite(radius)||radius<=0||radius>10) return res.status(422).json({error:"Plate-solution field geometry is outside supported limits."});
        const sex=(value,isRa=false)=>{
          const sign=value<0?"M":"",absolute=Math.abs(value);
          const total=isRa?absolute/15:absolute;
          const h=Math.floor(total),m=Math.floor((total-h)*60),sec=((total-h)*60-m)*60;
          return sign+String(h).padStart(2,"0")+"-"+String(m).padStart(2,"0")+"-"+sec.toFixed(2).padStart(5,"0");
        };
        const obsTime=observedAt.toISOString().replace("T","_").replace(/\.\d{3}Z$/,"");
        const raHalfWidth=Math.min(10,radius/Math.max(Math.abs(Math.cos(dec*Math.PI/180)),0.1));
        const paramsFor=(kind)=>{
          const q=new URLSearchParams({
            "sb-kind":kind,lat:String(latitude),lon:String(longitude),alt:String(altitudeM/1000),
            "obs-time":obsTime,"fov-ra-center":sex(ra,true),"fov-dec-center":sex(dec),
            "fov-ra-hwidth":String(raHalfWidth),"fov-dec-hwidth":String(radius),
            "vmag-lim":String(magnitudeLimit),"mag-required":"true","two-pass":"true",
            "suppress-first-pass":"true","req-elem":"false"
          });
          return "https://ssd-api.jpl.nasa.gov/sb_ident.api?"+q.toString();
        };
        const [asteroids,comets]=await Promise.all(["a","c"].map(async kind=>{
          const response=await fetch(paramsFor(kind),{signal:AbortSignal.timeout(60000)});
          const payload=await response.json().catch(()=>({}));
          if(!response.ok||payload.error) throw new Error("JPL catalogue query failed ("+response.status+"): "+String(payload.error||"service unavailable").slice(0,220));
          const fields=payload.fields_second||payload.fields_first||[];
          const rows=payload.data_second_pass||payload.data_first_pass||[];
          return {kind,version:payload.signature?.version||null,source:payload.signature?.source||"NASA/JPL Small-Body Identification API",observer:payload.observer||null,fields,rows};
        }));
        const normalise=(result)=>{
          const index=Object.fromEntries(result.fields.map((field,i)=>[field,i]));
          return result.rows.map(row=>({
            designation:row[index["Object name"]]||"Unlabelled catalogue object",
            ra:row[index["Astrometric RA (hh:mm:ss)"]]||null,
            dec:row[index['Astrometric Dec (dd mm\'ss")']]||null,
            separationArcsec:Number(row[index['Dist. from center Norm (")']]),
            visualMagnitude:Number(row[index["Visual magnitude (V)"]]),
            raRateDegPerSec:Number(row[index["RA rate (deg/s)"]]),
            decRateDegPerSec:Number(row[index["Dec rate (deg/s)"]])
          }));
        };
        const result={provider:"NASA/JPL Small-Body Identification API",queriedAt:new Date().toISOString(),observationTime:observedAt.toISOString(),fieldCenter:{raDeg:ra,decDeg:dec},fieldRadiusDeg:radius,observer:{latitude,longitude,altitudeM},magnitudeLimit,asteroids:normalise(asteroids),comets:normalise(comets),method:"two-pass field-of-view identification using the image plate-solution centre and exposure time",caveat:"A catalogue match is a predicted known object in the field, not proof that a particular detected pixel track is that object. Compare the measured target position, motion and uncertainty before classifying it."};
        await withUserTransaction(user.id,async db=>{
          await db.query("delete from discovery_matches where candidate_id=$1::uuid and user_id=$2 and catalogue='NASA/JPL SB Ident' ",[image.candidate_id,user.id]);
          const all=[...result.asteroids.map(x=>({...x,kind:"asteroid"})),...result.comets.map(x=>({...x,kind:"comet"}))];
          if(!all.length){
            await db.query("insert into discovery_matches (user_id,candidate_id,catalogue,match_status,response_metadata) values ($1,$2,'NASA/JPL SB Ident','no_match',$3::jsonb)",[user.id,image.candidate_id,JSON.stringify({queriedAt:result.queriedAt,observationTime:result.observationTime,fieldCenter:result.fieldCenter,fieldRadiusDeg:radius,magnitudeLimit,method:result.method})]);
          }else{
            for(const match of all.slice(0,100)){
              await db.query("insert into discovery_matches (user_id,candidate_id,catalogue,matched_designation,angular_separation_arcsec,match_status,response_metadata) values ($1,$2,'NASA/JPL SB Ident',$3,$4,'possible_match',$5::jsonb)",
                [user.id,image.candidate_id,match.designation,Number.isFinite(match.separationArcsec)?match.separationArcsec:null,JSON.stringify({kind:match.kind,ra:match.ra,dec:match.dec,visualMagnitude:Number.isFinite(match.visualMagnitude)?match.visualMagnitude:null,raRateDegPerSec:Number.isFinite(match.raRateDegPerSec)?match.raRateDegPerSec:null,decRateDegPerSec:Number.isFinite(match.decRateDegPerSec)?match.decRateDegPerSec:null,queriedAt:result.queriedAt,observationTime:result.observationTime})]);
            }
          }
        });
        return res.status(200).json(result);
      }

      if (action === "candidate") {
        const type = String(body.candidateType || "");
        const name = String(body.provisionalName || "").trim().slice(0, 120);
        const allowed = ["asteroid", "comet", "meteor_event"];
        if (!allowed.includes(type) || !name) return res.status(400).json({ error: "A valid candidateType and provisionalName are required" });
        const source = String(body.source || "manual").slice(0, 80);
        const firstDetectedAt = body.firstDetectedAt ? isoDate(body.firstDetectedAt) : null;
        if (body.firstDetectedAt && !firstDetectedAt) return res.status(400).json({ error: "firstDetectedAt must be a valid date" });
        const row = await withUserTransaction(user.id, async (db) => {
          const result = await db.query(
            `insert into discovery_candidates (user_id, candidate_type, provisional_name, source, first_detected_at, notes)
             values ($1,$2,$3,$4,$5,$6)
             returning id, candidate_type, provisional_name, status, source, first_detected_at, notes, created_at`,
            [user.id, type, name, source, firstDetectedAt, String(body.notes || "").slice(0, 3000) || null]
          );
          return result.rows[0];
        });
        return res.status(201).json({ candidate: row });
      }

      if (action === "observation") {
        const candidateId = String(body.candidateId || "");
        const sessionId = body.sessionId ? String(body.sessionId) : null;
        const imageId = body.imageId ? String(body.imageId) : null;
        const observedAt = isoDate(body.observedAt);
        if (!/^[0-9a-f-]{36}$/i.test(candidateId) || (sessionId && !/^[0-9a-f-]{36}$/i.test(sessionId)) || (imageId && !/^[0-9a-f-]{36}$/i.test(imageId)) || !observedAt) return res.status(400).json({ error: "Valid candidateId, sessionId and observedAt are required" });
        const optionalNumber = (value) => value === "" || value === null || value === undefined ? null : Number(value);
        const ra = optionalNumber(body.raDeg), dec = optionalNumber(body.decDeg), uncertainty = optionalNumber(body.uncertaintyArcsec), magnitude = optionalNumber(body.magnitude);
        const coordinateFrame = ["ICRS","FK5","apparent","unspecified"].includes(body.coordinateFrame) ? body.coordinateFrame : "unspecified";
        const equinox = String(body.equinox || "").trim().slice(0,40) || null;
        if ((ra !== null && (!Number.isFinite(ra) || ra < 0 || ra >= 360)) ||
            (dec !== null && (!Number.isFinite(dec) || dec < -90 || dec > 90)) ||
            ((ra === null) !== (dec === null)) ||
            (uncertainty !== null && (!Number.isFinite(uncertainty) || uncertainty < 0)) ||
            (magnitude !== null && !Number.isFinite(magnitude))) {
          return res.status(400).json({ error: "Check RA (0–360°), Dec (−90–90°), uncertainty and magnitude values" });
        }
        const row = await withUserTransaction(user.id, async (db) => {
          const owned = await db.query(
            "select c.id from discovery_candidates c where c.id=$1::uuid and c.user_id=$2 and ($3::uuid is null or exists(select 1 from discovery_sessions s where s.id=$3::uuid and s.user_id=$2 and s.started_at<=$5::timestamptz and (s.ended_at is null or s.ended_at>=$5::timestamptz))) and ($4::uuid is null or exists(select 1 from discovery_images i where i.id=$4::uuid and i.user_id=$2 and i.candidate_id=c.id and i.upload_status='validated' and i.captured_at=$5::timestamptz))",
            [candidateId,user.id,sessionId,imageId,observedAt]
          );
          if (!owned.rowCount) return null;
          const result = await db.query(
            `insert into discovery_observations
             (user_id,candidate_id,session_id,observed_at,ra_deg,dec_deg,positional_uncertainty_arcsec,magnitude,photometric_band,coordinate_frame,equinox,measurement_method,source_reference,notes)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
             returning id,candidate_id,session_id,observed_at,ra_deg,dec_deg,positional_uncertainty_arcsec,magnitude,photometric_band,coordinate_frame,equinox,measurement_method,source_reference,notes`,
            [user.id,candidateId,sessionId,observedAt,ra,dec,uncertainty,magnitude,String(body.band || "").slice(0,20)||null,coordinateFrame,equinox,
             String(body.method || "manual").slice(0,60),String(body.sourceReference || "").slice(0,500)||null,String(body.notes || "").slice(0,2000)||null]
          );
          if(imageId) await db.query("update discovery_images set observation_id=$1::uuid where id=$2::uuid and user_id=$3",[result.rows[0].id,imageId,user.id]);
          await db.query("update discovery_candidates set updated_at = now(), status = case when status = 'detected' then 'awaiting_review' else status end where id = $1::uuid and user_id = $2", [candidateId,user.id]);
          return result.rows[0];
        });
        if (!row) return res.status(404).json({ error: "Candidate not found in your private workspace" });
        return res.status(201).json({ observation: row });
      }

      if (action === "session") {
        const name = String(body.sessionName || "").trim().slice(0,120);
        const startedAt = isoDate(body.startedAt);
        if (!name || !startedAt) return res.status(400).json({ error: "sessionName and a valid startedAt are required" });
        const num = (v) => v === "" || v === null || v === undefined ? null : Number(v);
        const lat = num(body.latitude), lon = num(body.longitude), elevation = num(body.elevationM);
        if ((lat !== null && (!Number.isFinite(lat)||lat < -90||lat > 90)) || (lon !== null && (!Number.isFinite(lon)||lon < -180||lon > 180)) || (elevation !== null && !Number.isFinite(elevation))) {
          return res.status(400).json({ error: "Invalid observing-site coordinates or elevation" });
        }
        const row = await withUserTransaction(user.id, async (db) => {
          const result = await db.query(
            `insert into discovery_sessions (user_id,session_name,site_name,latitude,longitude,elevation_m,instrument,camera,started_at,conditions)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)
             returning id,session_name,site_name,latitude,longitude,elevation_m,instrument,camera,started_at,conditions,created_at`,
            [user.id,name,String(body.siteName||"").slice(0,120)||null,lat,lon,elevation,String(body.instrument||"").slice(0,160)||null,
             String(body.camera||"").slice(0,160)||null,startedAt,JSON.stringify(body.conditions&&typeof body.conditions==="object"?body.conditions:{})]
          );
          return result.rows[0];
        });
        return res.status(201).json({ session: row });
      }

      if (action === "review") {
        const candidateId = String(body.candidateId || "");
        const reviewStatus = String(body.reviewStatus || "");
        const allowed = ["needs_more_data", "false_positive", "known_object", "ready_for_external_review"];
        if (!/^[0-9a-f-]{36}$/i.test(candidateId) || !allowed.includes(reviewStatus)) {
          return res.status(400).json({ error: "Valid candidateId and reviewStatus are required" });
        }
        const candidateStatus = {
          needs_more_data: "follow_up_required",
          false_positive: "false_positive",
          known_object: "known_object",
          ready_for_external_review: "unmatched_candidate"
        }[reviewStatus];
        const result = await withUserTransaction(user.id, async (db) => {
          const owned = await db.query("select id from discovery_candidates where id = $1::uuid and user_id = $2", [candidateId, user.id]);
          if (!owned.rowCount) return null;
          const review = await db.query(
            "insert into discovery_reviews (user_id,candidate_id,review_status,review_notes) values ($1,$2,$3,$4) returning id,review_status,review_notes,created_at",
            [user.id,candidateId,reviewStatus,String(body.reviewNotes || "").slice(0,2000)||null]
          );
          await db.query("update discovery_candidates set status = $1, updated_at = now() where id = $2::uuid and user_id = $3", [candidateStatus,candidateId,user.id]);
          return review.rows[0];
        });
        if (!result) return res.status(404).json({ error: "Candidate not found in your private workspace" });
        return res.status(201).json({ review: result, candidateStatus });
      }
      return res.status(400).json({ error: "Unknown discovery action" });
    }

    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    console.error("Discovery Lab API error:", error.message);
    return res.status(500).json({ error: "Unable to process Discovery Lab request" });
  }
}
